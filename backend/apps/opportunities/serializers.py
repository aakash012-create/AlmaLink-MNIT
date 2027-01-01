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
        if not req or not req.user.is_authenticated:
            return False
        uid = req.user.id
        return any(bm.user_id == uid for bm in obj.bookmarks.all())

    def get_has_applied(self, obj: Opportunity) -> bool:
        req = self.context.get("request")
        if not req or not req.user.is_authenticated:
            return False
        uid = req.user.id
        return any(ap.applicant_id == uid for ap in obj.applications.all())


class ApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Application
        fields = ("id", "applicant", "opportunity", "note", "status", "created_at")
        read_only_fields = ("id", "applicant", "status", "created_at")
