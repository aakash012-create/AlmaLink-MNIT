import hashlib
import json
import mimetypes
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
import uuid

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.conf import settings
from django.db import transaction
from django.db.models import Prefetch, Q
from django.http import FileResponse, Http404, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.connections.models import Block
from apps.notifications.models import Notification
from .models import Attachment, Conversation, ConversationMember, Message
from .serializers import ConversationSerializer, MessageSerializer

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
VIDEO_EXTS = {".mp4", ".webm", ".mov"}
DOC_EXTS = {".pdf", ".doc", ".docx", ".txt", ".zip", ".ppt", ".pptx", ".xls", ".xlsx", ".csv"}
MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024  # 25 MB


def _cloudinary_configured() -> bool:
    return bool(
        getattr(settings, "CLOUDINARY_CLOUD_NAME", "")
        and getattr(settings, "CLOUDINARY_API_KEY", "")
        and getattr(settings, "CLOUDINARY_API_SECRET", "")
    )


def _upload_chat_media_to_cloudinary(upload, kind: str, folder: str = "almalink_mnit/chat") -> str:
    cloud = settings.CLOUDINARY_CLOUD_NAME
    api_key = settings.CLOUDINARY_API_KEY
    api_secret = settings.CLOUDINARY_API_SECRET
    timestamp = str(int(time.time()))
    sig_payload = f"folder={folder}&timestamp={timestamp}{api_secret}"
    signature = hashlib.sha1(sig_payload.encode("utf-8")).hexdigest()

    boundary = "----AlmaLinkChatBoundary" + uuid.uuid4().hex
    parts: list[bytes] = []

    def add_field(name: str, value: str) -> None:
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode("utf-8")
        )

    add_field("api_key", api_key)
    add_field("timestamp", timestamp)
    add_field("folder", folder)
    add_field("signature", signature)

    filename = os.path.basename(upload.name or "file").replace('"', "")
    ctype = getattr(upload, "content_type", "") or "application/octet-stream"
    upload.seek(0)
    file_bytes = upload.read()
    parts.append(
        (
            f"--{boundary}\r\n"
            f"Content-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n"
        ).encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    resource_type = "raw" if kind == "file" else "auto"
    req = Request(
        f"https://api.cloudinary.com/v1_1/{cloud}/{resource_type}/upload",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")[:240]
        raise APIException(f"Cloudinary upload failed ({exc.code}): {err_body}") from exc
    except (URLError, TimeoutError, ValueError) as exc:
        raise APIException(f"Cloudinary upload failed: {exc}") from exc

    secure_url = data.get("secure_url")
    if not secure_url:
        raise APIException("Cloudinary did not return a secure_url for the uploaded file.")
    return secure_url


def _classify_upload(upload) -> tuple[str, str]:
    if upload.size > MAX_CHAT_FILE_BYTES:
        raise ValidationError("File size must be 25 MB or less.")
    ext = os.path.splitext(upload.name or "")[1].lower()
    ctype = (getattr(upload, "content_type", "") or "").lower()
    if ext in IMAGE_EXTS or (ctype.startswith("image/") and ctype not in ("image/svg+xml", "image/gif")):
        return "image", ctype or mimetypes.guess_type(upload.name or "")[0] or "image/jpeg"
    if ext in VIDEO_EXTS or ctype.startswith("video/"):
        return "video", ctype or mimetypes.guess_type(upload.name or "")[0] or "video/mp4"
    if ext in DOC_EXTS:
        return "file", ctype or mimetypes.guess_type(upload.name or "")[0] or "application/octet-stream"
    raise ValidationError(
        "Unsupported file type. Allowed: photos (.jpg/.png/.webp), videos (.mp4/.webm/.mov), and documents (.pdf/.doc/.docx/.txt/.zip/.ppt/.pptx/.xls/.xlsx/.csv)."
    )


def _classify_url(url: str, hint_kind: str = "") -> tuple[str, str]:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValidationError("Attachment URL must start with https:// or http://.")
    ext = os.path.splitext(parsed.path)[1].lower()
    if ext in VIDEO_EXTS:
        return "video", mimetypes.guess_type(parsed.path)[0] or "video/mp4"
    if ext in IMAGE_EXTS:
        return "image", mimetypes.guess_type(parsed.path)[0] or "image/jpeg"
    if hint_kind in ("image", "video", "file"):
        return hint_kind, mimetypes.guess_type(parsed.path)[0] or "application/octet-stream"
    return "file", mimetypes.guess_type(parsed.path)[0] or "application/octet-stream"


def _is_platform_admin(user) -> bool:
    return bool(user and (user.is_superuser or getattr(user, "role", "") in ("admin", "moderator")))


def ensure_broadcast_conversation() -> Conversation:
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

    active_count = User.objects.filter(is_active=True).count()
    member_count = ConversationMember.objects.filter(conversation=conv).count()
    if not created and member_count >= active_count:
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
        ensure_broadcast_conversation()
        recent_messages = Prefetch(
            "messages",
            queryset=Message.objects.select_related("sender__profile")
            .prefetch_related("attachments")
            .order_by("-created_at"),
            to_attr="prefetched_messages",
        )
        return (
            Conversation.objects.filter(members__user=self.request.user)
            .prefetch_related("members__user__profile", recent_messages)
            .distinct()
            .order_by("-is_broadcast", "-updated_at")
        )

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
            return Response(ConversationSerializer(conv).data, status=status.HTTP_201_CREATED)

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
            return Response(ConversationSerializer(existing).data)
        conv = Conversation.objects.create(is_group=False, is_request=True)
        ConversationMember.objects.create(conversation=conv, user=request.user, accepted=True)
        ConversationMember.objects.create(conversation=conv, user=peer, accepted=False)
        return Response(ConversationSerializer(conv).data, status=status.HTTP_201_CREATED)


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
        msgs = (
            conv.messages.select_related("sender__profile", "reply_to__sender__profile")
            .prefetch_related("attachments", "reply_to__attachments")
            .all()
        )
        return Response(MessageSerializer(msgs, many=True, context={"request": request}).data)

    def post(self, request, conversation_id):
        conv, err = self._check_member(conversation_id, request.user)
        if err:
            return err
        if conv.is_broadcast:
            member = ConversationMember.objects.filter(conversation=conv, user=request.user).first()
            if not _is_platform_admin(request.user) and not (member and member.is_admin):
                raise PermissionDenied("Only admins can send messages in All MNIT Broadcast.")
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
            kind, ctype = _classify_upload(upload)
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
                if _cloudinary_configured():
                    secure_url = _upload_chat_media_to_cloudinary(upload, kind)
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
            .prefetch_related("attachments", "reply_to__attachments")
            .get(pk=msg.id)
        )
        data = MessageSerializer(msg, context={"request": request}).data
        _broadcast_event(conv.id, "chat.message", data)
        fallback = {"image": "Sent a photo", "video": "Sent a video", "file": "Sent a file"}.get(kind, "")
        _notify_members(conv, request.user, msg, fallback)
        return Response(data, status=status.HTTP_201_CREATED)


class MessageDetailView(APIView):
    """Edit or soft-delete a message (strictly sender-only + conversation member)."""

    def _get_own_message(self, conversation_id, message_id, user):
        if not ConversationMember.objects.filter(conversation_id=conversation_id, user=user).exists():
            raise PermissionDenied("You are not a member of this conversation.")
        msg = (
            Message.objects.select_related("sender__profile", "reply_to__sender__profile")
            .prefetch_related("attachments", "reply_to__attachments")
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

        if range_header and att.kind == "video":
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
                    return resp

        resp = FileResponse(open(path, "rb"), content_type=content_type)
        resp["Content-Length"] = str(file_size)
        resp["Accept-Ranges"] = "bytes"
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
        return Response(ConversationSerializer(conv).data)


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
        return Response(ConversationSerializer(conv).data, status=status.HTTP_200_OK)
