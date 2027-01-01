import mimetypes
import os

from django.db import transaction
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.connections.models import Block
from apps.messaging.models import Conversation, ConversationMember
from apps.messaging.views import _broadcast_event, _is_platform_admin
from apps.notifications.models import Notification
from apps.notifications.push import send_push_to_users
from common.storage import upload_media_with_overflow
from .models import CampusPing, CampusPingJoin, Poll, PollOption, PollVote, Story, StoryView
from .serializers import CampusPingSerializer, PollSerializer, StorySerializer

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_STORY_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_BG_STYLES = {"sunset", "indigo", "ocean", "emerald", "berry", "gold"}
ALLOWED_PING_CATEGORIES = {c for c, _ in CampusPing.Category.choices}


def _blocked_user_ids(user) -> set:
    return set(Block.objects.filter(blocker=user).values_list("blocked_id", flat=True)) | set(
        Block.objects.filter(blocked=user).values_list("blocker_id", flat=True)
    )


def _public_poll_payload(poll: Poll) -> dict:
    """Count-only WebSocket payload so recipients keep their own my_option_id state."""
    data = PollSerializer(poll).data
    return {
        "id": str(data["id"]),
        "conversation": str(data["conversation"]) if data["conversation"] else None,
        "author_id": str(data["author_id"]),
        "author_name": data["author_name"],
        "author_avatar_url": data["author_avatar_url"],
        "question": data["question"],
        "is_active": data["is_active"],
        "options": data["options"],
        "total_votes": data["total_votes"],
        "created_at": data["created_at"],
    }


def _ensure_conv_member(conv: Conversation, user):
    if conv.is_broadcast:
        ConversationMember.objects.get_or_create(
            conversation=conv,
            user=user,
            defaults={"accepted": True, "is_admin": _is_platform_admin(user)},
        )
        return
    if not ConversationMember.objects.filter(conversation=conv, user=user).exists():
        raise PermissionDenied("You are not a member of this conversation.")


class StoryListCreateView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        now = timezone.now()
        blocked = _blocked_user_ids(request.user)
        stories = (
            Story.objects.filter(expires_at__gt=now, author__is_active=True)
            .exclude(author_id__in=blocked)
            .select_related("author__profile")
            .prefetch_related("views")
            .order_by("created_at")
        )
        grouped: dict[str, dict] = {}
        for s in stories:
            serialized = StorySerializer(s, context={"request": request}).data
            aid = str(s.author_id)
            bucket = grouped.get(aid)
            if not bucket:
                bucket = {
                    "author_id": aid,
                    "author_name": serialized["author_name"],
                    "author_avatar_url": serialized["author_avatar_url"],
                    "is_mine": s.author_id == request.user.id,
                    "has_unseen": False,
                    "latest_at": serialized["created_at"],
                    "stories": [],
                }
                grouped[aid] = bucket
            if not serialized["is_viewed"]:
                bucket["has_unseen"] = True
            bucket["latest_at"] = serialized["created_at"]
            bucket["stories"].append(serialized)

        result = list(grouped.values())
        result.sort(key=lambda g: (0 if g["is_mine"] else (1 if g["has_unseen"] else 2), g["latest_at"]))
        return Response(result, status=status.HTTP_200_OK)

    def post(self, request):
        caption = (request.data.get("caption") or "").strip()[:240]
        campus_spot = (request.data.get("campus_spot") or "").strip()[:60]
        bg_style = (request.data.get("bg_style") or "sunset").strip().lower()
        if bg_style not in ALLOWED_BG_STYLES:
            bg_style = "sunset"
        upload = request.FILES.get("image")

        if not caption and not upload:
            raise ValidationError("Add a photo or short message to post a campus story.")

        image_url = ""
        image_file = None
        if upload:
            if upload.size > MAX_STORY_BYTES:
                raise ValidationError("Story photo must be 5 MB or less.")
            ext = os.path.splitext(upload.name or "")[1].lower()
            ctype = (getattr(upload, "content_type", "") or "").lower()
            if ext not in IMAGE_EXTS or (ctype and (not ctype.startswith("image/") or ctype in ("image/svg+xml", "image/gif"))):
                raise ValidationError("Only .jpg, .jpeg, .png, and .webp photos are allowed.")
            secure_url = upload_media_with_overflow(upload, folder="almalink_mnit/stories", resource_type="image")
            if secure_url:
                image_url = secure_url
            else:
                image_file = upload

        story = Story.objects.create(
            author=request.user,
            caption=caption,
            campus_spot=campus_spot,
            bg_style=bg_style,
            image_url=image_url,
            image_file=image_file,
        )
        story = Story.objects.select_related("author__profile").prefetch_related("views").get(pk=story.id)
        return Response(StorySerializer(story, context={"request": request}).data, status=status.HTTP_201_CREATED)


class StoryMediaStreamView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        story = get_object_or_404(Story, pk=pk, expires_at__gt=timezone.now())
        if not story.image_file:
            raise Http404("Story image not available.")
        try:
            path = story.image_file.path
        except ValueError as exc:
            raise Http404("Story path unavailable.") from exc
        if not os.path.exists(path):
            raise Http404("Story image not found.")
        guessed, _ = mimetypes.guess_type(path)
        resp = FileResponse(open(path, "rb"), content_type=guessed or "image/jpeg")
        resp["Cache-Control"] = "public, max-age=3600"
        return resp


class StoryViewMarkView(APIView):
    def post(self, request, pk):
        story = get_object_or_404(Story, pk=pk, expires_at__gt=timezone.now())
        if story.author_id != request.user.id:
            StoryView.objects.get_or_create(story=story, user=request.user)
        return Response({"views_count": story.views.count()}, status=status.HTTP_200_OK)


class StoryDeleteView(APIView):
    def delete(self, request, pk):
        story = get_object_or_404(Story, pk=pk)
        if story.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own stories.")
        if story.image_file:
            try:
                story.image_file.delete(save=False)
            except Exception:
                pass
        story.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PollListCreateView(APIView):
    def get(self, request):
        conv_id = request.query_params.get("conversation", "").strip()
        qs = (
            Poll.objects.select_related("author__profile")
            .prefetch_related("options", "votes")
            .filter(is_active=True)
        )
        if conv_id:
            conv = get_object_or_404(Conversation, pk=conv_id)
            _ensure_conv_member(conv, request.user)
            qs = qs.filter(conversation=conv)
        else:
            blocked = _blocked_user_ids(request.user)
            qs = qs.filter(conversation__isnull=True, author__is_active=True).exclude(author_id__in=blocked)
        return Response(PollSerializer(qs[:30], many=True, context={"request": request}).data)

    def post(self, request):
        question = (request.data.get("question") or "").strip()[:240]
        raw_options = request.data.get("options") or []
        conv_id = (request.data.get("conversation") or "").strip() or None

        if not question:
            raise ValidationError("Poll question is required.")
        if not isinstance(raw_options, list):
            raise ValidationError("Options must be a list.")
        clean_opts: list[str] = []
        seen: set[str] = set()
        for raw in raw_options:
            txt = str(raw).strip()[:100]
            if txt and txt.lower() not in seen:
                seen.add(txt.lower())
                clean_opts.append(txt)
        if len(clean_opts) < 2:
            raise ValidationError("Add at least 2 distinct poll options.")
        if len(clean_opts) > 6:
            raise ValidationError("Maximum 6 poll options allowed.")

        conv = None
        if conv_id:
            conv = get_object_or_404(Conversation, pk=conv_id)
            _ensure_conv_member(conv, request.user)

        with transaction.atomic():
            poll = Poll.objects.create(author=request.user, conversation=conv, question=question)
            PollOption.objects.bulk_create([
                PollOption(poll=poll, text=txt, order=idx) for idx, txt in enumerate(clean_opts)
            ])

        poll = Poll.objects.select_related("author__profile").prefetch_related("options", "votes").get(pk=poll.id)
        data = PollSerializer(poll, context={"request": request}).data
        if conv:
            _broadcast_event(conv.id, "chat.event", {"event": "poll_created", "poll": _public_poll_payload(poll)})
        return Response(data, status=status.HTTP_201_CREATED)


class PollVoteView(APIView):
    def post(self, request, pk):
        poll = get_object_or_404(Poll.objects.select_related("conversation"), pk=pk, is_active=True)
        if poll.conversation:
            _ensure_conv_member(poll.conversation, request.user)

        option_id = (request.data.get("option_id") or "").strip()
        option = get_object_or_404(PollOption, pk=option_id, poll=poll)

        existing = PollVote.objects.filter(poll=poll, user=request.user).first()
        if existing and existing.option_id == option.id:
            existing.delete()
        elif existing:
            existing.option = option
            existing.save(update_fields=["option"])
        else:
            PollVote.objects.create(poll=poll, option=option, user=request.user)

        poll = Poll.objects.select_related("author__profile").prefetch_related("options", "votes").get(pk=poll.id)
        data = PollSerializer(poll, context={"request": request}).data
        if poll.conversation_id:
            _broadcast_event(
                poll.conversation_id,
                "chat.event",
                {"event": "poll_updated", "poll": _public_poll_payload(poll)},
            )
        return Response(data, status=status.HTTP_200_OK)


class PollDeleteView(APIView):
    def delete(self, request, pk):
        poll = get_object_or_404(Poll, pk=pk)
        if poll.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own polls.")
        conv_id = poll.conversation_id
        poll_id = str(poll.id)
        poll.delete()
        if conv_id:
            _broadcast_event(conv_id, "chat.event", {"event": "poll_deleted", "poll_id": poll_id})
        return Response(status=status.HTTP_204_NO_CONTENT)


class CampusPingListCreateView(APIView):
    def get(self, request):
        now = timezone.now()
        blocked = _blocked_user_ids(request.user)
        category = (request.query_params.get("category") or "").strip().lower()
        qs = (
            CampusPing.objects.filter(expires_at__gt=now, author__is_active=True)
            .exclude(author_id__in=blocked)
            .select_related("author__profile")
            .prefetch_related("joins__user__profile")
        )
        if category and category in ALLOWED_PING_CATEGORIES:
            qs = qs.filter(category=category)
        return Response(CampusPingSerializer(qs[:40], many=True, context={"request": request}).data)

    def post(self, request):
        title = (request.data.get("title") or "").strip()[:120]
        location = (request.data.get("location") or "").strip()[:120]
        when_label = (request.data.get("when_label") or "Right now").strip()[:80]
        note = (request.data.get("note") or "").strip()[:280]
        category = (request.data.get("category") or "hangout").strip().lower()
        if category not in ALLOWED_PING_CATEGORIES:
            category = "hangout"
        if not title or not location:
            raise ValidationError("Title and location/route are required.")

        max_people = request.data.get("max_people")
        parsed_max = None
        if max_people not in (None, "", 0, "0"):
            try:
                parsed_max = int(max_people)
            except (TypeError, ValueError) as exc:
                raise ValidationError("max_people must be a valid number.") from exc
            if parsed_max < 1 or parsed_max > 50:
                raise ValidationError("max_people must be between 1 and 50.")

        ping = CampusPing.objects.create(
            author=request.user,
            category=category,
            title=title,
            location=location,
            when_label=when_label or "Right now",
            max_people=parsed_max,
            note=note,
        )
        ping = (
            CampusPing.objects.select_related("author__profile")
            .prefetch_related("joins__user__profile")
            .get(pk=ping.id)
        )
        return Response(CampusPingSerializer(ping, context={"request": request}).data, status=status.HTTP_201_CREATED)


class CampusPingJoinToggleView(APIView):
    def post(self, request, pk):
        ping = get_object_or_404(CampusPing, pk=pk, expires_at__gt=timezone.now())
        if ping.author_id == request.user.id:
            raise ValidationError("You are already hosting this ping.")

        existing = CampusPingJoin.objects.filter(ping=ping, user=request.user).first()
        if existing:
            existing.delete()
        else:
            if ping.max_people and ping.joins.count() >= ping.max_people:
                raise ValidationError("All spots for this ping are already full.")
            CampusPingJoin.objects.create(ping=ping, user=request.user)
            try:
                joiner_name = (
                    getattr(request.user.profile, "display_name", request.user.email)
                    if hasattr(request.user, "profile")
                    else request.user.email
                )
                title = f"{joiner_name} is in!"
                body = f'Joined your {ping.get_category_display()}: "{ping.title}" ({ping.location})'
                Notification.objects.create(
                    recipient_id=ping.author_id,
                    event_type="ping_join",
                    title=title[:140],
                    body=body[:260],
                )
                send_push_to_users([ping.author_id], title=title[:140], body=body[:260], data={"open_path": "/feed"})
            except Exception:
                pass

        ping = (
            CampusPing.objects.select_related("author__profile")
            .prefetch_related("joins__user__profile")
            .get(pk=ping.id)
        )
        return Response(CampusPingSerializer(ping, context={"request": request}).data, status=status.HTTP_200_OK)


class CampusPingDeleteView(APIView):
    def delete(self, request, pk):
        ping = get_object_or_404(CampusPing, pk=pk)
        if ping.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own pings.")
        ping.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
