import uuid
from django.conf import settings
from django.db import models


class Post(models.Model):
    class PostType(models.TextChoices):
        UPDATE = "update", "Campus Update"
        QUESTION = "question", "Question"
        OPPORTUNITY = "opportunity", "Opportunity Share"
        STORY = "story", "Alumni Story"
        PROJECT = "project", "Project Highlight"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="posts")
    post_type = models.CharField(max_length=20, choices=PostType.choices, default=PostType.UPDATE, db_index=True)
    title = models.CharField(max_length=180, blank=True, default="")
    body = models.TextField(blank=True, default="")
    link_url = models.URLField(blank=True, default="")
    tags = models.JSONField(default=list, blank=True)
    is_deleted = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]


class PostMedia(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="media")
    storage_key = models.CharField(max_length=255, blank=True, default="")
    file = models.FileField(upload_to="posts/%Y/%m/", blank=True, null=True)
    media_url = models.URLField(max_length=500, blank=True, default="")
    media_type = models.CharField(max_length=16, default="image")  # "image" | "video"
    content_type = models.CharField(max_length=60, blank=True, default="")
    size_bytes = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class Like(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="post_likes")
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="likes")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "post"], name="uniq_like_user_post")]


class Bookmark(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="post_bookmarks")
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="bookmarks")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "post"], name="uniq_bookmark_user_post")]
