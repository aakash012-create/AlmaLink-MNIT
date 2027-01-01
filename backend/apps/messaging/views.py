import mimetypes
import os
import re
from urllib.parse import urlparse

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.cache import cache
from django.db import transaction
from django.db.models import Count, OuterRef, Q, Subquery
from django.http import FileResponse, Http404, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.connections.models import Block
from apps.notifications.models import Notification
from apps.notifications.push import send_push_to_users
from common.storage import upload_media_with_overflow
from .models import Attachment, Conversation, ConversationMember, Message, MessageReaction
from .serializers import ConversationSerializer, MessageSerializer

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
VIDEO_EXTS = {".mp4", ".webm", ".mov"}
AUDIO_EXTS = {".ogg", ".mp3", ".m4a", ".wav", ".aac", ".opus", ".weba"}
DOC_EXTS = {".pdf", ".doc", ".docx", ".txt", ".zip", ".ppt", ".pptx", ".xls", ".xlsx", ".csv"}
MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024  # 25 MB


def _classify_upload(upload, hint_kind: str = "") -> tuple[str, str]:
    if upload.size > MAX_CHAT_FILE_BYTES:
        raise ValidationError("File size must be 25 MB or less.")
    ext = os.path.splitext(upload.name or "")[1].lower()
    ctype = (getattr(upload, "content_type", "") or "").lower()
    # Check audio BEFORE video so MediaRecorder .webm voice notes classify as "audio".
    if (
        ctype.startswith("audio/")
        or ext in AUDIO_EXTS
        or (hint_kind == "audio" and ext in (".webm", ".mp4"))
    ):
        return "audio", ctype or mimetypes.guess_type(upload.name or "")[0] or "audio/webm"
    if ext in IMAGE_EXTS or (ctype.startswith("image/") and ctype not in ("image/svg+xml", "image/gif")):
        return "image", ctype or mimetypes.guess_type(upload.name or "")[0] or "image/jpeg"
    if ext in VIDEO_EXTS or ctype.startswith("video/"):
        return "video", ctype or mimetypes.guess_type(upload.name or "")[0] or "video/mp4"
    if ext in DOC_EXTS:
        return "file", ctype or mimetypes.guess_type(upload.name or "")[0] or "application/octet-stream"
    raise ValidationError(
        "Unsupported file type. Allowed: photos (.jpg/.png/.webp), videos (.mp4/.webm/.mov), voice/audio (.webm/.ogg/.m4a/.mp3/.wav/.aac/.opus), and documents (.pdf/.doc/.docx/.txt/.zip/.ppt/.pptx/.xls/.xlsx/.csv)."
    )


def _classify_url(url: str, hint_kind: str = "") -> tuple[str, str]:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValidationError("Attachment URL must start with https:// or http://.")
    ext = os.path.splitext(parsed.path)[1].lower()
    if hint_kind == "audio" or ext in AUDIO_EXTS:
        return "audio", mimetypes.guess_type(parsed.path)[0] or "audio/webm"
    if ext in VIDEO_EXTS:
        return "video", mimetypes.guess_type(parsed.path)[0] or "video/mp4"
    if ext in IMAGE_EXTS:
        return "image", mimetypes.guess_type(parsed.path)[0] or "image/jpeg"
    if hint_kind in ("image", "video", "audio", "file"):
        return hint_kind, mimetypes.guess_type(parsed.path)[0] or "application/octet-stream"
    return "file", mimetypes.guess_type(parsed.path)[0] or "application/octet-stream"


def _is_platform_admin(user) -> bool:
    return bool(user and (user.is_superuser or getattr(user, "role", "") in ("admin", "moderator")))


def ensure_broadcast_conversation(user=None) -> Conversation:
    """Ensure the single All MNIT Broadcast channel exists and includes all active registered users."""
    conv = Conversation.objects.filter(is_broadcast=True).first()
    created = False
    if not conv:
        conv = Conversation.objects.create(
            is_group=True,
            is_broadcast=True,
            name="All MNIT Broadcast",
            is_request=False,
        )
        created = True

    if user is not None and not created:
        # Always guarantee the calling user is in Broadcast with 1 cheap check.
        if not ConversationMember.objects.filter(conversation=conv, user=user).exists():
            ConversationMember.objects.get_or_create(
                conversation=conv,
                user=user,
                defaults={"accepted": True, "is_admin": _is_platform_admin(user)},
            )

    sync_key = f"broadcast_synced_{conv.id}"
    if not created and cache.get(sync_key):
        return conv

    active_count = User.objects.filter(is_active=True).count()
    member_count = ConversationMember.objects.filter(conversation=conv).count()
    if not created and member_count >= active_count:
        cache.set(sync_key, True, 60)
        return conv

    active_users = User.objects.filter(is_active=True).only("id", "role", "is_superuser")
    existing_ids = set(ConversationMember.objects.filter(conversation=conv).values_list("user_id", flat=True))
    to_create = [
        ConversationMember(
            conversation=conv,
            user_id=u.id,
            accepted=True,
            is_admin=_is_platform_admin(u),
        )
        for u in active_users
        if u.id not in existing_ids
    ]
    if to_create:
        ConversationMember.objects.bulk_create(to_create, ignore_conflicts=True)
    cache.set(sync_key, True, 60)
    return conv


def _notify_members(conv: Conversation, sender, message: Message, fallback_label: str = "") -> None:
    """Create in-app Notification rows for unmuted recipients in this conversation."""
    try:
        sender_name = (
            getattr(sender.profile, "display_name", sender.email)
            if hasattr(sender, "profile")
            else sender.email
        )
        recipient_ids = list(
            ConversationMember.objects.filter(conversation=conv, is_muted=False)
            .exclude(user_id=sender.id)
            .values_list("user_id", flat=True)
        )
        if not recipient_ids:
            return
        if conv.is_broadcast:
            title = conv.name or "All MNIT Broadcast"
            event_type = "broadcast_message"
        elif conv.is_group:
            title = f"{sender_name} in {conv.name or 'Group Chat'}"
            event_type = "group_message"
        else:
            title = f"New message from {sender_name}"
            event_type = "direct_message"
        body = (message.body.strip() or fallback_label or "Sent an attachment")[:260]
        Notification.objects.bulk_create([
            Notification(recipient_id=rid, event_type=event_type, title=title[:140], body=body)
            for rid in recipient_ids
        ])
        send_push_to_users(
            recipient_ids,
            title=title[:140],
            body=body,
            data={"open_path": "/messages", "event_type": event_type},
        )
    except Exception:
        pass


def _broadcast_event(conversation_id, event_type: str, payload: dict) -> None:
    try:
        layer = get_channel_layer()
        if not layer:
            return
        async_to_sync(layer.group_send)(
            f"chat_{conversation_id}",
            {"type": event_type, "message": payload},
        )
    except Exception:
        pass


def _file_slice_iterator(path: str, start: int, length: int, chunk_size: int = 8192 * 8):
    with open(path, "rb") as fh:
        fh.seek(start)
        remaining = length
        while remaining > 0:
            data = fh.read(min(chunk_size, remaining))
            if not data:
                break
            remaining -= len(data)
            yield data


class ConversationListCreateView(generics.ListCreateAPIView):
    serializer_class = ConversationSerializer

    def get_queryset(self):
        ensure_broadcast_conversation(user=self.request.user)
        last_msg_subquery = (
            Message.objects.filter(conversation=OuterRef("pk"))
            .order_by("-created_at")
            .values("id")[:1]
        )
        return (
            Conversation.objects.filter(members__user=self.request.user)
            .annotate(last_message_id=Subquery(last_msg_subquery))
            .select_related("pinned_message__sender__profile")
            .prefetch_related("members__user__profile", "pinned_message__attachments")
            .distinct()
            .order_by("-is_broadcast", "-updated_at")
        )

    def _hydrate_conversation_summaries(self, convs):
        """Attach _last_message and _unread_count in 2 small batched queries (no full-history load)."""
        if not convs:
            return
        last_ids = [c.last_message_id for c in convs if getattr(c, "last_message_id", None)]
        last_by_id = {}
        if last_ids:
            for m in Message.objects.filter(pk__in=last_ids).select_related("sender__profile").prefetch_related("attachments"):
                last_by_id[m.id] = m

        me_id = self.request.user.id
        q_filter = Q()
        has_cond = False
        for c in convs:
            c._last_message = last_by_id.get(getattr(c, "last_message_id", None))
            me_member = next((m for m in c.members.all() if m.user_id == me_id), None)
            if me_member:
                cond = Q(conversation_id=c.id)
                if me_member.last_read_at:
                    cond &= Q(created_at__gt=me_member.last_read_at)
                q_filter |= cond
                has_cond = True

        unread_by_conv = {}
        if has_cond:
            rows = (
                Message.objects.filter(q_filter, is_deleted=False)
                .exclude(sender_id=me_id)
                .values("conversation_id")
                .annotate(cnt=Count("id"))
            )
            unread_by_conv = {row["conversation_id"]: row["cnt"] for row in rows}
        for c in convs:
            c._unread_count = unread_by_conv.get(c.id, 0)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        items = list(page) if page is not None else list(queryset)
        self._hydrate_conversation_summaries(items)
        serializer = self.get_serializer(items, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        if request.data.get("is_group"):
            group_name = (request.data.get("name") or "").strip()[:120]
            raw_ids = request.data.get("member_ids") or []
            if not group_name:
                return Response({"detail": "Group name is required."}, status=status.HTTP_400_BAD_REQUEST)
            if not isinstance(raw_ids, list):
                return Response({"detail": "member_ids must be a list."}, status=status.HTTP_400_BAD_REQUEST)

            blocked_ids = set(
                Block.objects.filter(blocker=request.user).values_list("blocked_id", flat=True)
            ) | set(
                Block.objects.filter(blocked=request.user).values_list("blocker_id", flat=True)
            )
            peers = (
                User.objects.filter(pk__in=raw_ids, is_active=True)
                .exclude(pk=request.user.id)
                .exclude(pk__in=blocked_ids)
                .distinct()
            )
            with transaction.atomic():
                conv = Conversation.objects.create(
                    is_group=True, name=group_name, created_by=request.user, is_request=False
                )
                ConversationMember.objects.create(
                    conversation=conv, user=request.user, accepted=True, is_admin=True
                )
                for peer in peers:
                    ConversationMember.objects.create(
                        conversation=conv, user=peer, accepted=True, is_admin=False
                    )
            return Response(ConversationSerializer(conv, context={"request": request}).data, status=status.HTTP_201_CREATED)

        peer_id = request.data.get("recipient_id")
        peer = User.objects.filter(pk=peer_id, is_active=True).first()
        if not peer or peer == request.user:
            return Response({"detail": "Valid recipient_id required."}, status=status.HTTP_400_BAD_REQUEST)
        if Block.objects.filter(Q(blocker=request.user, blocked=peer) | Q(blocker=peer, blocked=request.user)).exists():
            return Response({"detail": "Messaging blocked between users."}, status=status.HTTP_403_FORBIDDEN)
        existing = (
            Conversation.objects.filter(is_group=False, members__user=request.user)
            .filter(members__user=peer)
            .first()
        )
        if existing:
            return Response(ConversationSerializer(existing, context={"request": request}).data)
        conv = Conversation.objects.create(is_group=False, is_request=True)
        ConversationMember.objects.create(conversation=conv, user=request.user, accepted=True)
        ConversationMember.objects.create(conversation=conv, user=peer, accepted=False)
        return Response(ConversationSerializer(conv, context={"request": request}).data, status=status.HTTP_201_CREATED)


class ConversationMessagesView(APIView):
    """Only conversation/group members may read or send messages (anti-IDOR)."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _check_member(self, conversation_id, user):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return None, Response({"detail": "Conversation not found."}, status=status.HTTP_404_NOT_FOUND)
        if conv.is_broadcast:
            ConversationMember.objects.get_or_create(
                conversation=conv,
                user=user,
                defaults={"accepted": True, "is_admin": _is_platform_admin(user)},
            )
            return conv, None
        if not ConversationMember.objects.filter(conversation=conv, user=user).exists():
            raise PermissionDenied("You are not a member of this conversation.")
        return conv, None

    def get(self, request, conversation_id):
        conv, err = self._check_member(conversation_id, request.user)
        if err:
            return err
        base_qs = conv.messages.select_related("sender__profile", "reply_to__sender__profile").prefetch_related(
            "attachments", "reply_to__attachments", "reactions"
        )
        # Keep latest 80 messages on 1-to-1 DMs for fast loading; return full history for groups & All broadcast.
        if not conv.is_group and not conv.is_broadcast and request.query_params.get("all") != "1":
            recent_desc = list(base_qs.order_by("-created_at")[:80])
            msgs = list(reversed(recent_desc))
        else:
            msgs = base_qs.all()
        return Response(MessageSerializer(msgs, many=True, context={"request": request}).data)

    def post(self, request, conversation_id):
        conv, err = self._check_member(conversation_id, request.user)
        if err:
            return err
        body = (request.data.get("body") or "").strip()
        upload = request.FILES.get("file")
        file_url = (request.data.get("file_url") or "").strip()
        hint_kind = (request.data.get("kind") or "").strip().lower()
        reply_to_id = request.data.get("reply_to")

        if not body and not upload and not file_url:
            return Response(
                {"detail": "Message text, photo, video, or file is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reply_target = None
        if reply_to_id:
            reply_target = Message.objects.filter(pk=reply_to_id, conversation=conv).first()
            if not reply_target:
                return Response(
                    {"detail": "Reply target not found in this conversation."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        kind = ""
        ctype = ""
        if upload:
            kind, ctype = _classify_upload(upload, hint_kind=hint_kind)
        elif file_url:
            kind, ctype = _classify_url(file_url, hint_kind)

        with transaction.atomic():
            msg = Message.objects.create(
                conversation=conv,
                sender=request.user,
                body=body,
                reply_to=reply_target,
            )
            if upload:
                safe_name = os.path.basename(upload.name or "file")[:255]
                secure_url = upload_media_with_overflow(
                    upload,
                    folder="almalink_mnit/chat",
                    resource_type="raw" if kind == "file" else ("video" if kind == "audio" else "auto"),
                )
                if secure_url:
                    Attachment.objects.create(
                        message=msg,
                        file_url=secure_url,
                        file_name=safe_name,
                        kind=kind,
                        content_type=ctype,
                        size_bytes=upload.size or 0,
                    )
                else:
                    Attachment.objects.create(
                        message=msg,
                        file=upload,
                        storage_key=safe_name,
                        file_name=safe_name,
                        kind=kind,
                        content_type=ctype,
                        size_bytes=upload.size or 0,
                    )
            elif file_url:
                parsed_name = os.path.basename(urlparse(file_url).path) or "attachment"
                Attachment.objects.create(
                    message=msg,
                    file_url=file_url,
                    file_name=parsed_name[:255],
                    kind=kind,
                    content_type=ctype,
                    size_bytes=0,
                )
            conv.save(update_fields=["updated_at"])

        msg = (
            Message.objects.select_related("sender__profile", "reply_to__sender__profile")
            .prefetch_related("attachments", "reply_to__attachments", "reactions")
            .get(pk=msg.id)
        )
        data = MessageSerializer(msg, context={"request": request}).data
        _broadcast_event(conv.id, "chat.message", data)
        fallback = {
            "image": "Sent a photo",
            "video": "Sent a video",
            "audio": "Sent a voice message",
            "file": "Sent a file",
        }.get(kind, "")
        _notify_members(conv, request.user, msg, fallback)
        return Response(data, status=status.HTTP_201_CREATED)


class MessageDetailView(APIView):
    """Edit or soft-delete a message (strictly sender-only + conversation member)."""

    def _get_own_message(self, conversation_id, message_id, user):
        if not ConversationMember.objects.filter(conversation_id=conversation_id, user=user).exists():
            raise PermissionDenied("You are not a member of this conversation.")
        msg = (
            Message.objects.select_related("sender__profile", "reply_to__sender__profile")
            .prefetch_related("attachments", "reply_to__attachments", "reactions")
            .filter(pk=message_id, conversation_id=conversation_id)
            .first()
        )
        if not msg:
            return None, Response({"detail": "Message not found."}, status=status.HTTP_404_NOT_FOUND)
        if msg.sender_id != user.id:
            raise PermissionDenied("You can only edit or delete your own messages.")
        return msg, None

    def patch(self, request, conversation_id, message_id):
        msg, err = self._get_own_message(conversation_id, message_id, request.user)
        if err:
            return err
        if msg.is_deleted:
            return Response({"detail": "Cannot edit a deleted message."}, status=status.HTTP_400_BAD_REQUEST)
        new_body = (request.data.get("body") or "").strip()
        if not new_body and not msg.attachments.exists():
            return Response({"detail": "Message text cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
        msg.body = new_body
        msg.edited_at = timezone.now()
        msg.save(update_fields=["body", "edited_at"])
        data = MessageSerializer(msg, context={"request": request}).data
        _broadcast_event(conversation_id, "chat.event", {"event": "updated", "message": data})
        return Response(data, status=status.HTTP_200_OK)

    def delete(self, request, conversation_id, message_id):
        msg, err = self._get_own_message(conversation_id, message_id, request.user)
        if err:
            return err
        if not msg.is_deleted:
            for att in msg.attachments.all():
                if att.file:
                    try:
                        att.file.delete(save=False)
                    except Exception:
                        pass
            msg.attachments.all().delete()
            msg.body = ""
            msg.is_deleted = True
            msg.save(update_fields=["body", "is_deleted"])
        data = MessageSerializer(msg, context={"request": request}).data
        _broadcast_event(conversation_id, "chat.event", {"event": "deleted", "message": data})
        return Response(data, status=status.HTTP_200_OK)


class ChatAttachmentStreamView(APIView):
    """Serve uploaded chat attachments with HTTP Range (206) support for smooth video playback."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, attachment_id):
        att = get_object_or_404(Attachment, pk=attachment_id, message__is_deleted=False)
        if not att.file:
            raise Http404("Attachment file not available.")
        try:
            path = att.file.path
        except ValueError as exc:
            raise Http404("Attachment path unavailable.") from exc
        if not os.path.exists(path):
            raise Http404("Attachment file not available on disk.")

        file_size = os.path.getsize(path)
        guessed, _ = mimetypes.guess_type(path)
        content_type = att.content_type or guessed or "application/octet-stream"
        range_header = request.headers.get("Range") or request.META.get("HTTP_RANGE", "")

        if range_header and att.kind in ("video", "audio"):
            match = RANGE_RE.match(range_header.strip())
            if match:
                first_str, last_str = match.groups()
                start = int(first_str) if first_str else 0
                end = int(last_str) if last_str else file_size - 1
                end = min(end, file_size - 1)
                if start <= end < file_size:
                    length = end - start + 1
                    resp = StreamingHttpResponse(
                        _file_slice_iterator(path, start, length),
                        status=206,
                        content_type=content_type,
                    )
                    resp["Content-Range"] = f"bytes {start}-{end}/{file_size}"
                    resp["Content-Length"] = str(length)
                    resp["Accept-Ranges"] = "bytes"
                    resp["Cache-Control"] = "public, max-age=86400"
                    return resp

        resp = FileResponse(open(path, "rb"), content_type=content_type)
        resp["Content-Length"] = str(file_size)
        resp["Accept-Ranges"] = "bytes"
        resp["Cache-Control"] = "public, max-age=86400"
        if att.kind == "file":
            safe_name = os.path.basename(att.file_name or "download").replace('"', "")
            resp["Content-Disposition"] = f'attachment; filename="{safe_name}"'
        return resp


class ConversationAcceptView(APIView):
    """Accept a pending message request."""

    def post(self, request, conversation_id):
        member = ConversationMember.objects.filter(conversation_id=conversation_id, user=request.user).first()
        if not member:
            raise PermissionDenied("You are not a member of this conversation.")
        member.accepted = True
        member.save(update_fields=["accepted"])
        conv = member.conversation
        if not conv.members.filter(accepted=False).exists():
            conv.is_request = False
            conv.save(update_fields=["is_request", "updated_at"])
        return Response(ConversationSerializer(conv, context={"request": request}).data)


class ConversationAddMembersView(APIView):
    """Add members to a group chat (group creator or group admin only)."""

    def post(self, request, conversation_id):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return Response({"detail": "Group not found."}, status=status.HTTP_404_NOT_FOUND)
        if not conv.is_group:
            return Response({"detail": "Can only add members to a group chat."}, status=status.HTTP_400_BAD_REQUEST)
        requester = ConversationMember.objects.filter(conversation=conv, user=request.user).first()
        if not requester or (not requester.is_admin and conv.created_by_id != request.user.id):
            raise PermissionDenied("Only group admins can add members.")

        raw_ids = request.data.get("member_ids") or []
        if not isinstance(raw_ids, list) or not raw_ids:
            return Response({"detail": "member_ids list is required."}, status=status.HTTP_400_BAD_REQUEST)

        blocked_ids = set(
            Block.objects.filter(blocker=request.user).values_list("blocked_id", flat=True)
        ) | set(
            Block.objects.filter(blocked=request.user).values_list("blocker_id", flat=True)
        )
        peers = User.objects.filter(pk__in=raw_ids, is_active=True).exclude(pk__in=blocked_ids)
        for peer in peers:
            ConversationMember.objects.get_or_create(
                conversation=conv, user=peer, defaults={"accepted": True, "is_admin": False}
            )
        conv.save(update_fields=["updated_at"])
        return Response(ConversationSerializer(conv).data, status=status.HTTP_200_OK)


class ConversationLeaveView(APIView):
    """Leave a group chat (removes caller from membership so they can no longer access messages)."""

    def post(self, request, conversation_id):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return Response({"detail": "Group not found."}, status=status.HTTP_404_NOT_FOUND)
        if not conv.is_group:
            return Response({"detail": "Leave is only supported for group chats."}, status=status.HTTP_400_BAD_REQUEST)
        if conv.is_broadcast:
            return Response(
                {"detail": "You cannot leave All MNIT Broadcast. Mute it instead to silence notifications."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        member = ConversationMember.objects.filter(conversation=conv, user=request.user).first()
        if not member:
            raise PermissionDenied("You are not a member of this group.")
        member.delete()
        return Response({"detail": "Left group."}, status=status.HTTP_200_OK)


class ConversationMuteView(APIView):
    """Toggle or set per-user mute state on any DM, group, or All MNIT Broadcast channel."""

    def post(self, request, conversation_id):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return Response({"detail": "Conversation not found."}, status=status.HTTP_404_NOT_FOUND)
        if conv.is_broadcast:
            member, _ = ConversationMember.objects.get_or_create(
                conversation=conv,
                user=request.user,
                defaults={"accepted": True, "is_admin": _is_platform_admin(request.user)},
            )
        else:
            member = ConversationMember.objects.filter(conversation=conv, user=request.user).first()
            if not member:
                raise PermissionDenied("You are not a member of this conversation.")
        if "is_muted" in request.data:
            member.is_muted = bool(request.data.get("is_muted"))
        else:
            member.is_muted = not member.is_muted
        member.save(update_fields=["is_muted"])
        return Response(ConversationSerializer(conv, context={"request": request}).data, status=status.HTTP_200_OK)


ALLOWED_REACTIONS = {"❤️", "👍", "😂", "😮", "😢", "🙏", "🔥", "🎉"}


class MessageReactView(APIView):
    """Toggle or change a WhatsApp-style emoji reaction on a message (members only)."""

    def post(self, request, conversation_id, message_id):
        if not ConversationMember.objects.filter(conversation_id=conversation_id, user=request.user).exists():
            raise PermissionDenied("You are not a member of this conversation.")
        msg = (
            Message.objects.select_related("sender__profile", "reply_to__sender__profile")
            .prefetch_related("attachments", "reply_to__attachments", "reactions")
            .filter(pk=message_id, conversation_id=conversation_id)
            .first()
        )
        if not msg:
            return Response({"detail": "Message not found."}, status=status.HTTP_404_NOT_FOUND)
        if msg.is_deleted:
            return Response({"detail": "Cannot react to a deleted message."}, status=status.HTTP_400_BAD_REQUEST)
        emoji = (request.data.get("emoji") or "").strip()
        if not emoji or len(emoji) > 16 or emoji not in ALLOWED_REACTIONS:
            return Response({"detail": "Unsupported reaction emoji."}, status=status.HTTP_400_BAD_REQUEST)

        existing = MessageReaction.objects.filter(message=msg, user=request.user).first()
        actor_emoji = emoji
        if existing and existing.emoji == emoji:
            existing.delete()
            actor_emoji = None
        elif existing:
            existing.emoji = emoji
            existing.save(update_fields=["emoji"])
        else:
            MessageReaction.objects.create(message=msg, user=request.user, emoji=emoji)

        msg = (
            Message.objects.select_related("sender__profile", "reply_to__sender__profile")
            .prefetch_related("attachments", "reply_to__attachments", "reactions")
            .get(pk=msg.id)
        )
        data = MessageSerializer(msg, context={"request": request}).data
        _broadcast_event(
            conversation_id,
            "chat.event",
            {
                "event": "reaction",
                "message_id": str(msg.id),
                "actor_id": str(request.user.id),
                "actor_emoji": actor_emoji,
                "reactions": [{"emoji": r["emoji"], "count": r["count"]} for r in data["reactions"]],
            },
        )
        return Response(data, status=status.HTTP_200_OK)


class ConversationPinView(APIView):
    """Pin or unpin a message inside a DM, group, or All MNIT Broadcast (members allowed)."""

    def post(self, request, conversation_id):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return Response({"detail": "Conversation not found."}, status=status.HTTP_404_NOT_FOUND)
        if conv.is_broadcast:
            ConversationMember.objects.get_or_create(
                conversation=conv,
                user=request.user,
                defaults={"accepted": True, "is_admin": _is_platform_admin(request.user)},
            )
        elif not ConversationMember.objects.filter(conversation=conv, user=request.user).exists():
            raise PermissionDenied("You are not a member of this conversation.")

        message_id = request.data.get("message_id")
        if not message_id:
            conv.pinned_message = None
            conv.save(update_fields=["pinned_message", "updated_at"])
        else:
            target = Message.objects.filter(pk=message_id, conversation=conv, is_deleted=False).first()
            if not target:
                return Response({"detail": "Message not found."}, status=status.HTTP_404_NOT_FOUND)
            conv.pinned_message = None if conv.pinned_message_id == target.id else target
            conv.save(update_fields=["pinned_message", "updated_at"])

        conv_data = ConversationSerializer(conv, context={"request": request}).data
        _broadcast_event(
            conversation_id,
            "chat.event",
            {"event": "pinned", "conversation_id": str(conv.id), "pinned_message": conv_data["pinned_message"]},
        )
        return Response(conv_data, status=status.HTTP_200_OK)


class ConversationUnreadCountView(APIView):
    """Lightweight total unread message count across all conversations for nav badges."""

    def get(self, request):
        ensure_broadcast_conversation(user=request.user)
        memberships = list(
            ConversationMember.objects.filter(user=request.user).values("conversation_id", "last_read_at")
        )
        if not memberships:
            return Response({"unread_count": 0, "unread_conversations": 0})
        q_filter = Q()
        for m in memberships:
            cond = Q(conversation_id=m["conversation_id"])
            if m["last_read_at"]:
                cond &= Q(created_at__gt=m["last_read_at"])
            q_filter |= cond
        counts = (
            Message.objects.filter(q_filter, is_deleted=False)
            .exclude(sender=request.user)
            .values("conversation_id")
            .annotate(cnt=Count("id"))
        )
        total = 0
        unread_convs = 0
        for row in counts:
            total += row["cnt"]
            unread_convs += 1
        return Response({"unread_count": total, "unread_conversations": unread_convs})


class ConversationMarkReadView(APIView):
    """Record caller's last_read_at timestamp for WhatsApp-style double-check read receipts."""

    def post(self, request, conversation_id):
        member = ConversationMember.objects.filter(conversation_id=conversation_id, user=request.user).first()
        if not member:
            raise PermissionDenied("You are not a member of this conversation.")
        now = timezone.now()
        member.last_read_at = now
        member.save(update_fields=["last_read_at"])
        _broadcast_event(
            conversation_id,
            "chat.event",
            {"event": "read", "user_id": str(request.user.id), "last_read_at": now.isoformat()},
        )
        return Response({"last_read_at": now.isoformat()}, status=status.HTTP_200_OK)
