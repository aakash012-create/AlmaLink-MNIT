from rest_framework import serializers
from .models import AuditLog, ModerationAction, Report


class ReportSerializer(serializers.ModelSerializer):
    reporter_email = serializers.EmailField(source="reporter.email", read_only=True)

    class Meta:
        model = Report
        fields = ("id", "reporter", "reporter_email", "target_type", "target_id", "reason", "details", "status", "appeal_note", "created_at")
        read_only_fields = ("id", "reporter", "reporter_email", "status", "created_at")


class ModerationActionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ModerationAction
        fields = ("id", "report", "moderator", "action_type", "reason", "created_at")
        read_only_fields = ("id", "moderator", "created_at")


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True, default="system")

    class Meta:
        model = AuditLog
        fields = ("id", "actor_email", "action", "target_type", "target_id", "reason", "created_at")
        read_only_fields = fields
