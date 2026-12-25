from rest_framework import serializers
from .models import AlumniExperience, AlumniProfile


class AlumniExperienceSerializer(serializers.ModelSerializer):
    class Meta:
        model = AlumniExperience
        fields = ("id", "company", "title", "start_year", "end_year", "summary")


class AlumniProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    display_name = serializers.CharField(source="user.profile.display_name", read_only=True)
    department = serializers.CharField(source="user.profile.department", read_only=True)
    graduation_year = serializers.IntegerField(source="user.profile.graduation_year", read_only=True)
    verification_status = serializers.CharField(source="user.verification_status", read_only=True)
    experiences = AlumniExperienceSerializer(many=True, read_only=True)

    class Meta:
        model = AlumniProfile
        fields = (
            "id", "user_id", "display_name", "department", "graduation_year",
            "verification_status", "current_company", "current_role", "location",
            "linkedin_url", "career_story", "open_to_mentor", "open_to_refer", "experiences",
        )
