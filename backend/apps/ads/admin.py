from django.contrib import admin

from .models import AdCampaign


@admin.register(AdCampaign)
class AdCampaignAdmin(admin.ModelAdmin):
    list_display = (
        "sponsor_name", "title", "placement", "is_active",
        "priority", "impressions", "clicks", "created_at",
    )
    list_filter = ("placement", "is_active")
    search_fields = ("sponsor_name", "title", "body")
