from django.contrib import admin

from .models import DeviceToken, Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("title", "recipient", "event_type", "read_at", "created_at")
    list_filter = ("event_type", "read_at")
    search_fields = ("title", "body", "recipient__email")
    readonly_fields = ("created_at",)


@admin.register(DeviceToken)
class DeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "updated_at", "token")
    list_filter = ("platform",)
    search_fields = ("user__email", "token")
    readonly_fields = ("updated_at",)
