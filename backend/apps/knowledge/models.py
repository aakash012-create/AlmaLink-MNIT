import uuid
from django.conf import settings
from django.db import models


class KnowledgePost(models.Model):
    class Kind(models.TextChoices):
        QA = "qa", "Subject Q&A"
        RESOURCE = "resource", "Learning Resource"
        INTERVIEW = "interview", "Interview Experience"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="knowledge_posts")
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.QA)
    subject = models.CharField(max_length=80, blank=True, default="")
    title = models.CharField(max_length=180)
    body = models.TextField()
    resource_url = models.URLField(blank=True, default="")
    upvotes = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
