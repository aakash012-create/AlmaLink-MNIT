from rest_framework import serializers
from .models import Application, Opportunity


class OpportunitySerializer(serializers.ModelSerializer):
    creator_name = serializers.CharField(source="creator.profile.display_name", read_only=True, default="")
    is_saved = serializers.SerializerMethodField()
    has_applied = serializers.SerializerMethodField()

    class Meta:
        model = Opportunity
        fields = (
            "id", "creator", "creator_name", "title", "organization", "category", "location",
            "description", "source_url", "deadline", "is_active", "is_saved", "has_applied", "created_at",
        )
        read_only_fields = ("id", "creator", "creator_name", "created_at")

    def get_is_saved(self, obj: Opportunity) -> bool:
        req = self.context.get("request")
        return bool(req and req.user.is_authenticated and obj.bookmarks.filter(user=req.user).exists())

    def get_has_applied(self, obj: Opportunity) -> bool:
        req = self.context.get("request")
        return bool(req and req.user.is_authenticated and obj.applications.filter(applicant=req.user).exists())


class ApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Application
        fields = ("id", "applicant", "opportunity", "note", "status", "created_at")
        read_only_fields = ("id", "applicant", "status", "created_at")
