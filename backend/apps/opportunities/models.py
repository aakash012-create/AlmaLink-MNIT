import uuid
from django.conf import settings
from django.db import models


class Opportunity(models.Model):
    class Category(models.TextChoices):
        INTERNSHIP = "internship", "Internship"
        JOB = "job", "Full-Time Job"
        HACKATHON = "hackathon", "Hackathon"
        RESEARCH = "research", "Research"
        REFERRAL = "referral", "Referral"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="opportunities")
    title = models.CharField(max_length=160)
    organization = models.CharField(max_length=120)
    category = models.CharField(max_length=20, choices=Category.choices, db_index=True)
    location = models.CharField(max_length=120, default="Remote / Jaipur")
    description = models.TextField()
    source_url = models.URLField(blank=True, default="")
    deadline = models.DateField(null=True, blank=True, db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["deadline", "-created_at"]


class OpportunityBookmark(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_opportunities")
    opportunity = models.ForeignKey(Opportunity, on_delete=models.CASCADE, related_name="bookmarks")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "opportunity"], name="uniq_opp_bookmark")]


class Application(models.Model):
    """Idempotent opportunity application (Blueprint Page 9)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    applicant = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="opportunity_applications")
    opportunity = models.ForeignKey(Opportunity, on_delete=models.CASCADE, related_name="applications")
    note = models.TextField(blank=True, default="")
    status = models.CharField(max_length=24, default="submitted")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["applicant", "opportunity"], name="uniq_opp_application")]
