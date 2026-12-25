from rest_framework import serializers
from .models import DeviceToken, Notification


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ("id", "event_type", "title", "body", "read_at", "created_at")
        read_only_fields = ("id", "event_type", "title", "body", "created_at")


class DeviceTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeviceToken
        fields = ("id", "token", "platform", "updated_at")
