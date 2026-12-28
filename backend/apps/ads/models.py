"""Sponsored Ad campaigns managed by the app owner (Facebook/Meta-style placements)."""
import uuid

from django.conf import settings
from django.db import models


class AdCampaign(models.Model):
    class Placement(models.TextChoices):
        ALL = "all", "All Placements"
        FEED_INLINE = "feed_inline", "Campus Feed (Inline Native Card)"
        CHAT_LIST = "chat_list", "Chats List Footer"
        SIDEBAR_RAIL = "sidebar_rail", "Desktop Right Rail"
        MOBILE_BANNER = "mobile_banner", "Android Banner"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    sponsor_name = models.CharField(max_length=100)
    title = models.CharField(max_length=140)
    body = models.TextField(max_length=500, blank=True, default="")
    image_url = models.URLField(max_length=500, blank=True, default="")
    cta_label = models.CharField(max_length=40, default="Learn More")
    target_url = models.URLField(max_length=500)
    placement = models.CharField(
        max_length=24, choices=Placement.choices, default=Placement.ALL, db_index=True
    )
    is_active = models.BooleanField(default=True, db_index=True)
    priority = models.IntegerField(default=0)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    impressions = models.PositiveIntegerField(default=0)
    clicks = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="ad_campaigns"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-priority", "-created_at"]

    @property
    def ctr_percent(self) -> float:
        if self.impressions == 0:
            return 0.0
        return round((self.clicks / self.impressions) * 100.0, 2)

    def __str__(self) -> str:
        return f"{self.sponsor_name} — {self.title} ({self.placement})"
