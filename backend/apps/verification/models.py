"""Verification requests for students, alumni, and student->alumni transitions (Blueprint Pages 3 & 10)."""
import uuid
from django.conf import settings
from django.db import models


class VerificationRequest(models.Model):
    class VerificationType(models.TextChoices):
        STUDENT = "student", "Current Student Verification"
        POSTGRADUATE = "postgraduate", "Postgraduate Verification"
        ALUMNI = "alumni", "Alumni Verification"
        STUDENT_TO_ALUMNI = "student_to_alumni", "Graduation Transition (Student to Alumni)"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending Review"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="verification_requests")
    verification_type = models.CharField(max_length=24, choices=VerificationType.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING, db_index=True)
    # Minimal opaque storage key only (never exposed in public responses)
    evidence_key = models.CharField(max_length=255, blank=True, default="")
    note = models.TextField(blank=True, default="")
    review_note = models.TextField(blank=True, default="")
    submitted_at = models.DateTimeField(auto_now_add=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_verifications"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"{self.user.email} — {self.verification_type} ({self.status})"
