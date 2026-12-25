import uuid
from django.conf import settings
from django.db import models


class LostFoundItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="lost_found_items")
    item_type = models.CharField(max_length=12, choices=[("lost", "Lost"), ("found", "Found")])
    title = models.CharField(max_length=140)
    location_description = models.CharField(max_length=180, blank=True, default="")
    description = models.TextField(blank=True, default="")
    status = models.CharField(max_length=16, choices=[("open", "Open"), ("recovered", "Recovered")], default="open")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
