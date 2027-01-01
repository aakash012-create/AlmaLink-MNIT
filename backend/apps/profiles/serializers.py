from rest_framework import serializers
from .models import Profile


def resolve_avatar_url(profile, request=None) -> str:
    if not profile:
        return ""
    url = getattr(profile, "avatar_url", "") or ""
    if url:
        return url
    avatar_file = getattr(profile, "avatar_file", None)
    if avatar_file:
        rel = f"/api/v1/profile/{profile.user_id}/avatar/"
        return request.build_absolute_uri(rel) if request else rel
    avatar_key = getattr(profile, "avatar_key", "") or ""
    if avatar_key.startswith("https://") or avatar_key.startswith("http://"):
        return avatar_key
    return ""


def resolve_user_avatar_url(user, request=None) -> str:
    try:
        profile = user.profile
    except Exception:
        return ""
    return resolve_avatar_url(profile, request=request)


class PublicProfileSerializer(serializers.ModelSerializer):
    """Privacy-safe serializer: omits private_phone, enrollment_ref, and email unless user opts in."""

    user_id = serializers.UUIDField(source="user.id", read_only=True)
    role = serializers.CharField(source="user.role", read_only=True)
    verification_status = serializers.CharField(source="user.verification_status", read_only=True)
    email = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            "id", "user_id", "display_name", "headline", "department", "degree",
            "admission_year", "graduation_year", "academic_status", "hostel",
            "bio", "skills", "interests", "avatar_key", "avatar_url", "profile_visibility",
            "role", "verification_status", "email", "updated_at",
        )
        read_only_fields = ("id", "user_id", "avatar_url", "role", "verification_status", "updated_at")

    def get_email(self, obj: Profile):
        return obj.user.email if obj.show_email else None

    def get_avatar_url(self, obj: Profile) -> str:
        return resolve_avatar_url(obj, request=self.context.get("request"))


class OwnProfileSerializer(PublicProfileSerializer):
    class Meta(PublicProfileSerializer.Meta):
        fields = PublicProfileSerializer.Meta.fields + ("show_email", "private_phone", "enrollment_ref")
