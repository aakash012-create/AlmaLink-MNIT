from rest_framework import serializers
from apps.profiles.serializers import resolve_user_avatar_url
from .models import Attachment, Conversation, ConversationMember, Message


class AttachmentSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = Attachment
        fields = ("id", "kind", "file_name", "content_type", "size_bytes", "url")

    def get_url(self, obj: Attachment) -> str:
        if obj.file_url:
            return obj.file_url
        if obj.file:
            rel = f"/api/v1/conversations/attachments/{obj.id}/"
            req = self.context.get("request")
            return req.build_absolute_uri(rel) if req else rel
        if obj.storage_key and (
            obj.storage_key.startswith("https://") or obj.storage_key.startswith("http://")
        ):
            return obj.storage_key
        return ""


class MessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.UUIDField(source="sender.id", read_only=True)
    sender_name = serializers.CharField(source="sender.profile.display_name", read_only=True, default="Member")
    sender_avatar_url = serializers.SerializerMethodField()
    body = serializers.SerializerMethodField()
    attachments = serializers.SerializerMethodField()
    reply_preview = serializers.SerializerMethodField()
    reactions = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = (
            "id", "conversation", "sender_id", "sender_name", "sender_avatar_url", "body",
            "reply_to", "reply_preview", "attachments", "reactions",
            "edited_at", "is_deleted", "created_at",
        )
        read_only_fields = (
            "id", "conversation", "sender_id", "sender_name", "sender_avatar_url",
            "reply_preview", "attachments", "reactions", "edited_at", "is_deleted", "created_at",
        )

    def get_sender_avatar_url(self, obj: Message) -> str:
        return resolve_user_avatar_url(obj.sender, request=self.context.get("request"))

    def get_reactions(self, obj: Message):
        if obj.is_deleted:
            return []
        req = self.context.get("request")
        me_id = req.user.id if req and getattr(req, "user", None) and req.user.is_authenticated else None
        grouped: dict[str, dict] = {}
        for r in obj.reactions.all():
            bucket = grouped.setdefault(r.emoji, {"emoji": r.emoji, "count": 0, "mine": False})
            bucket["count"] += 1
            if me_id and r.user_id == me_id:
                bucket["mine"] = True
        return list(grouped.values())

    def get_body(self, obj: Message) -> str:
        return "" if obj.is_deleted else obj.body

    def get_attachments(self, obj: Message):
        if obj.is_deleted:
            return []
        return AttachmentSerializer(obj.attachments.all(), many=True, context=self.context).data

    def get_reply_preview(self, obj: Message):
        target = obj.reply_to
        if not target:
            return None
        name = (
            getattr(target.sender.profile, "display_name", target.sender.email)
            if hasattr(target.sender, "profile")
            else target.sender.email
        )
        if target.is_deleted:
            snippet = "This message was deleted"
            kind = None
        else:
            first_att = target.attachments.first()
            kind = first_att.kind if first_att else None
            snippet = target.body.strip()[:120]
            if not snippet and first_att:
                snippet = {
                    "image": "Photo",
                    "video": "Video",
                    "audio": "Voice message",
                }.get(first_att.kind, first_att.file_name or "File")
        return {
            "id": str(target.id),
            "sender_name": name,
            "body": snippet,
            "kind": kind,
            "is_deleted": target.is_deleted,
        }


class ConversationMemberSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    display_name = serializers.CharField(source="user.profile.display_name", read_only=True, default="")
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = ConversationMember
        fields = ("user_id", "display_name", "avatar_url", "accepted", "is_admin", "is_muted", "last_read_at")

    def get_avatar_url(self, obj: ConversationMember) -> str:
        return resolve_user_avatar_url(obj.user, request=self.context.get("request"))


class ConversationSerializer(serializers.ModelSerializer):
    members = ConversationMemberSerializer(many=True, read_only=True)
    last_message = serializers.SerializerMethodField()
    pinned_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = (
            "id", "is_group", "is_broadcast", "name", "created_by",
            "is_request", "pinned_message", "unread_count", "members", "last_message", "updated_at",
        )

    def get_unread_count(self, obj: Conversation) -> int:
        if hasattr(obj, "_unread_count"):
            return int(obj._unread_count or 0)
        req = self.context.get("request")
        me = getattr(req, "user", None)
        if not me or not me.is_authenticated:
            return 0
        me_member = next((m for m in obj.members.all() if m.user_id == me.id), None)
        if not me_member:
            return 0
        last_read = me_member.last_read_at
        prefetched = getattr(obj, "prefetched_messages", None)
        if prefetched is not None:
            return sum(
                1
                for msg in prefetched
                if not msg.is_deleted
                and msg.sender_id != me.id
                and (last_read is None or msg.created_at > last_read)
            )
        qs = obj.messages.filter(is_deleted=False).exclude(sender_id=me.id)
        if last_read is not None:
            qs = qs.filter(created_at__gt=last_read)
        return qs.count()

    def get_pinned_message(self, obj: Conversation):
        msg = obj.pinned_message
        if not msg or msg.is_deleted:
            return None
        sender_name = (
            getattr(msg.sender.profile, "display_name", msg.sender.email)
            if hasattr(msg.sender, "profile")
            else msg.sender.email
        )
        snippet = msg.body.strip()[:140]
        if not snippet:
            first_att = msg.attachments.first()
            snippet = {"image": "Photo", "video": "Video", "audio": "Voice message"}.get(
                first_att.kind, first_att.file_name or "Attachment"
            ) if first_att else "Message"
        return {"id": str(msg.id), "sender_name": sender_name, "body": snippet}

    def get_last_message(self, obj: Conversation):
        if hasattr(obj, "_last_message"):
            msg = obj._last_message
        else:
            prefetched = getattr(obj, "prefetched_messages", None)
            if prefetched is not None:
                msg = prefetched[0] if prefetched else None
            else:
                msg = obj.messages.select_related("sender__profile").prefetch_related("attachments").order_by("-created_at").first()
        if not msg:
            return None
        if msg.is_deleted:
            body_preview = "This message was deleted"
        elif msg.body.strip():
            body_preview = msg.body
        else:
            first_att = msg.attachments.first()
            if first_att:
                body_preview = {
                    "image": "Photo",
                    "video": "Video",
                    "audio": "Voice message",
                }.get(first_att.kind, first_att.file_name or "File")
            else:
                body_preview = ""
        sender_name = (
            getattr(msg.sender.profile, "display_name", msg.sender.email)
            if hasattr(msg.sender, "profile")
            else msg.sender.email
        )
        return {
            "sender_name": sender_name,
            "body": body_preview,
            "created_at": msg.created_at.isoformat(),
        }
