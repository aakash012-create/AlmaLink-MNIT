"""Interactive campus features: 24-hour Stories, Live Polls, and Hangout/Ride-Share Pings."""
from datetime import timedelta
import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


def default_story_expiry():
    return timezone.now() + timedelta(hours=24)


def default_ping_expiry():
    return timezone.now() + timedelta(hours=12)


class Story(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="stories")
    caption = models.CharField(max_length=240, blank=True, default="")
    campus_spot = models.CharField(max_length=60, blank=True, default="")
    bg_style = models.CharField(max_length=24, default="sunset")
    image_file = models.FileField(upload_to="stories/%Y/%m/", blank=True, null=True)
    image_url = models.URLField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    expires_at = models.DateTimeField(default=default_story_expiry, db_index=True)

    class Meta:
        ordering = ["created_at"]


class StoryView(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    story = models.ForeignKey(Story, on_delete=models.CASCADE, related_name="views")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="story_views")
    viewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["story", "user"], name="uniq_story_view_user")]


class Poll(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="created_polls")
    conversation = models.ForeignKey(
        "messaging.Conversation", on_delete=models.CASCADE, null=True, blank=True, related_name="polls"
    )
    question = models.CharField(max_length=240)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]


class PollOption(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    poll = models.ForeignKey(Poll, on_delete=models.CASCADE, related_name="options")
    text = models.CharField(max_length=100)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]


class PollVote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    poll = models.ForeignKey(Poll, on_delete=models.CASCADE, related_name="votes")
    option = models.ForeignKey(PollOption, on_delete=models.CASCADE, related_name="votes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="poll_votes")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["poll", "user"], name="uniq_poll_vote_user")]


class CampusPing(models.Model):
    class Category(models.TextChoices):
        HANGOUT = "hangout", "Hangout"
        RIDE = "ride", "Ride-Share"
        STUDY = "study", "Study Session"
        SPORTS = "sports", "Sports"
        CANTEEN = "canteen", "Canteen / Chai"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="campus_pings")
    category = models.CharField(max_length=16, choices=Category.choices, default=Category.HANGOUT, db_index=True)
    title = models.CharField(max_length=120)
    location = models.CharField(max_length=120)
    when_label = models.CharField(max_length=80, default="Right now")
    max_people = models.PositiveSmallIntegerField(null=True, blank=True)
    note = models.CharField(max_length=280, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    expires_at = models.DateTimeField(default=default_ping_expiry, db_index=True)

    class Meta:
        ordering = ["-created_at"]


class CampusPingJoin(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ping = models.ForeignKey(CampusPing, on_delete=models.CASCADE, related_name="joins")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="joined_pings")
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["ping", "user"], name="uniq_ping_join_user")]
