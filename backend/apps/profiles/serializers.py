from rest_framework import serializers
from .models import Profile


class PublicProfileSerializer(serializers.ModelSerializer):
    """Privacy-safe serializer: omits private_phone, enrollment_ref, and email unless user opts in."""

    user_id = serializers.UUIDField(source="user.id", read_only=True)
    role = serializers.CharField(source="user.role", read_only=True)
    verification_status = serializers.CharField(source="user.verification_status", read_only=True)
    email = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            "id", "user_id", "display_name", "headline", "department", "degree",
            "admission_year", "graduation_year", "academic_status", "hostel",
            "bio", "skills", "interests", "avatar_key", "profile_visibility",
            "role", "verification_status", "email", "updated_at",
        )
        read_only_fields = ("id", "user_id", "role", "verification_status", "updated_at")

    def get_email(self, obj: Profile):
        return obj.user.email if obj.show_email else None


class OwnProfileSerializer(PublicProfileSerializer):
    class Meta(PublicProfileSerializer.Meta):
        fields = PublicProfileSerializer.Meta.fields + ("show_email", "private_phone", "enrollment_ref")
