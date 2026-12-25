from rest_framework import serializers
from .models import Block, Connection


class ConnectionSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source="sender.profile.display_name", read_only=True, default="")
    receiver_name = serializers.CharField(source="receiver.profile.display_name", read_only=True, default="")

    class Meta:
        model = Connection
        fields = ("id", "sender", "sender_name", "receiver", "receiver_name", "status", "message", "created_at")
        read_only_fields = ("id", "sender", "sender_name", "receiver_name", "status", "created_at")


class BlockSerializer(serializers.ModelSerializer):
    blocked_name = serializers.CharField(source="blocked.profile.display_name", read_only=True, default="")

    class Meta:
        model = Block
        fields = ("id", "blocked", "blocked_name", "created_at")
        read_only_fields = ("id", "blocked_name", "created_at")
