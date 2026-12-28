from rest_framework import serializers
from .models import Conversation, ConversationMember, Message


class MessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.UUIDField(source="sender.id", read_only=True)
    sender_name = serializers.CharField(source="sender.profile.display_name", read_only=True, default="Member")

    class Meta:
        model = Message
        fields = ("id", "conversation", "sender_id", "sender_name", "body", "created_at")
        read_only_fields = ("id", "conversation", "sender_id", "sender_name", "created_at")


class ConversationMemberSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    display_name = serializers.CharField(source="user.profile.display_name", read_only=True, default="")

    class Meta:
        model = ConversationMember
        fields = ("user_id", "display_name", "accepted", "is_admin")


class ConversationSerializer(serializers.ModelSerializer):
    members = ConversationMemberSerializer(many=True, read_only=True)
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = ("id", "is_group", "name", "created_by", "is_request", "members", "last_message", "updated_at")

    def get_last_message(self, obj: Conversation):
        msg = obj.messages.order_by("-created_at").first()
        return MessageSerializer(msg).data if msg else None
