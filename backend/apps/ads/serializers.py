from urllib.parse import urlparse

from rest_framework import serializers

from .models import AdCampaign


def _validate_http_url(value: str, field_name: str) -> str:
    if not value:
        return value
    parsed = urlparse(value.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise serializers.ValidationError(f"{field_name} must be a valid http:// or https:// URL.")
    return value.strip()


class AdCampaignPublicSerializer(serializers.ModelSerializer):
    class Meta:
        model = AdCampaign
        fields = (
            "id", "sponsor_name", "title", "body", "image_url",
            "cta_label", "target_url", "placement", "priority",
        )
        read_only_fields = fields


class AdCampaignAdminSerializer(serializers.ModelSerializer):
    ctr_percent = serializers.FloatField(read_only=True)

    class Meta:
        model = AdCampaign
        fields = (
            "id", "sponsor_name", "title", "body", "image_url",
            "cta_label", "target_url", "placement", "is_active",
            "priority", "starts_at", "ends_at", "impressions",
            "clicks", "ctr_percent", "created_at", "updated_at",
        )
        read_only_fields = ("id", "impressions", "clicks", "ctr_percent", "created_at", "updated_at")

    def validate_target_url(self, value: str) -> str:
        return _validate_http_url(value, "target_url")

    def validate_image_url(self, value: str) -> str:
        return _validate_http_url(value, "image_url")
