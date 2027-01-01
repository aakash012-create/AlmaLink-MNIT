"""One-to-one user profile with privacy visibility defaults (Blueprint Page 8).
Private fields (enrollment_ref, private_phone) are NEVER returned in public profile responses.
"""
import uuid
from django.conf import settings
from django.db import models


class Profile(models.Model):
    class Visibility(models.TextChoices):
        PUBLIC = "public", "Visible to all verified members"
        CONNECTIONS = "connections", "Visible to connections only"
        PRIVATE = "private", "Only me"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    display_name = models.CharField(max_length=120, db_index=True)
    headline = models.CharField(max_length=180, blank=True, default="")
    department = models.CharField(max_length=100, blank=True, default="", db_index=True)
    degree = models.CharField(max_length=60, blank=True, default="B.Tech")
    admission_year = models.PositiveIntegerField(null=True, blank=True, db_index=True)
    graduation_year = models.PositiveIntegerField(null=True, blank=True, db_index=True)
    academic_status = models.CharField(max_length=30, default="student", db_index=True)
    hostel = models.CharField(max_length=60, blank=True, default="")
    bio = models.TextField(blank=True, default="")
    skills = models.JSONField(default=list, blank=True)
    interests = models.JSONField(default=list, blank=True)
    avatar_key = models.CharField(max_length=255, blank=True, default="")
    avatar_file = models.FileField(upload_to="avatars/%Y/%m/", blank=True, null=True)
    avatar_url = models.URLField(max_length=500, blank=True, default="")
    profile_visibility = models.CharField(max_length=20, choices=Visibility.choices, default=Visibility.PUBLIC)
    show_email = models.BooleanField(default=False)
    # Sensitive private fields — strictly excluded from PublicProfileSerializer
    private_phone = models.CharField(max_length=20, blank=True, default="")
    enrollment_ref = models.CharField(max_length=40, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=["department", "admission_year"]),
            models.Index(fields=["academic_status", "graduation_year"]),
        ]

    def __str__(self) -> str:
        return f"{self.display_name} ({self.department})"
