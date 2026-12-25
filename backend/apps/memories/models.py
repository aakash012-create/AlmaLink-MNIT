import uuid
from django.conf import settings
from django.db import models


class BatchMemory(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="batch_memories")
    batch_year = models.PositiveIntegerField(db_index=True)
    campus_spot = models.CharField(max_length=100, default="Hostel Courtyard")
    title = models.CharField(max_length=160)
    story = models.TextField()
    visibility = models.CharField(max_length=20, default="verified_only")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
