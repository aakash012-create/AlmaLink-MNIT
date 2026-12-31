from rest_framework import serializers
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
    body = serializers.SerializerMethodField()
    attachments = serializers.SerializerMethodField()
    reply_preview = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = (
            "id", "conversation", "sender_id", "sender_name", "body",
            "reply_to", "reply_preview", "attachments",
            "edited_at", "is_deleted", "created_at",
        )
        read_only_fields = (
            "id", "conversation", "sender_id", "sender_name",
            "reply_preview", "attachments", "edited_at", "is_deleted", "created_at",
        )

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

    class Meta:
        model = ConversationMember
        fields = ("user_id", "display_name", "accepted", "is_admin", "is_muted")


class ConversationSerializer(serializers.ModelSerializer):
    members = ConversationMemberSerializer(many=True, read_only=True)
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = (
            "id", "is_group", "is_broadcast", "name", "created_by",
            "is_request", "members", "last_message", "updated_at",
        )

    def get_last_message(self, obj: Conversation):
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
