"""Alumni profile extending the persistent User identity (no duplicate accounts after graduation)."""
import uuid
from django.conf import settings
from django.db import models


class AlumniProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="alumni_profile")
    current_company = models.CharField(max_length=120, blank=True, default="")
    current_role = models.CharField(max_length=120, blank=True, default="")
    location = models.CharField(max_length=120, blank=True, default="Jaipur, Rajasthan")
    linkedin_url = models.URLField(blank=True, default="")
    career_story = models.TextField(blank=True, default="")
    open_to_mentor = models.BooleanField(default=True)
    open_to_refer = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)


class AlumniExperience(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    alumni_profile = models.ForeignKey(AlumniProfile, on_delete=models.CASCADE, related_name="experiences")
    company = models.CharField(max_length=120)
    title = models.CharField(max_length=120)
    start_year = models.PositiveIntegerField()
    end_year = models.PositiveIntegerField(null=True, blank=True)
    summary = models.TextField(blank=True, default="")
