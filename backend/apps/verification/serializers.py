from rest_framework import serializers
from .models import VerificationRequest


class VerificationRequestSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = VerificationRequest
        fields = (
            "id", "user", "user_email", "verification_type", "status",
            "note", "review_note", "submitted_at", "reviewed_by", "reviewed_at",
        )
        read_only_fields = ("id", "user", "user_email", "status", "review_note", "submitted_at", "reviewed_by", "reviewed_at")
