from rest_framework import serializers
from .models import MentorProfile, MentorshipRequest, MentorshipSession


class MentorProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    display_name = serializers.CharField(source="user.profile.display_name", read_only=True)
    department = serializers.CharField(source="user.profile.department", read_only=True)
    headline = serializers.CharField(source="user.profile.headline", read_only=True)
    verification_status = serializers.CharField(source="user.verification_status", read_only=True)

    class Meta:
        model = MentorProfile
        fields = (
            "id", "user_id", "display_name", "department", "headline", "verification_status",
            "is_available", "topics", "max_active_mentees", "availability_note", "updated_at",
        )
        read_only_fields = ("id", "user_id", "updated_at")


class MentorshipRequestSerializer(serializers.ModelSerializer):
    mentor_name = serializers.CharField(source="mentor.profile.display_name", read_only=True, default="")
    mentee_name = serializers.CharField(source="mentee.profile.display_name", read_only=True, default="")

    class Meta:
        model = MentorshipRequest
        fields = (
            "id", "mentor", "mentor_name", "mentee", "mentee_name", "topic", "message",
            "status", "feedback_rating", "feedback_note", "created_at", "updated_at",
        )
        read_only_fields = ("id", "mentee", "mentor_name", "mentee_name", "status", "created_at", "updated_at")


class MentorshipSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = MentorshipSession
        fields = ("id", "request", "scheduled_for", "agenda", "notes", "created_at")
