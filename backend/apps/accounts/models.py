"""Custom User model (UUID PK), email OTP verification tokens, and password reset tokens."""
from datetime import timedelta
import secrets
import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("Email address is required.")
        normalized = self.normalize_email(email).strip().lower()
        user = self.model(email=normalized, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("role", User.Role.ADMIN)
        extra_fields.setdefault("verification_status", User.VerificationStatus.VERIFIED_ALUMNI)
        extra_fields.setdefault("email_verified", True)
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        STUDENT = "student", "Current student"
        POSTGRADUATE = "postgraduate", "Postgraduate student"
        ALUMNI = "alumni", "Alumnus/alumna"
        MENTOR = "mentor", "Mentor"
        MODERATOR = "moderator", "Moderator"
        ADMIN = "admin", "Super administrator"

    class AccountStatus(models.TextChoices):
        ACTIVE = "active", "Active"
        PENDING_EMAIL = "pending_email", "Pending email OTP"
        PENDING_APPROVAL = "pending_approval", "Pending owner approval"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"
        DELETED = "deleted", "Deleted"

    class AuthProvider(models.TextChoices):
        EMAIL = "email", "Email & Password"
        GOOGLE = "google", "Google Sign-In"

    class VerificationStatus(models.TextChoices):
        UNVERIFIED = "unverified", "Unverified"
        PENDING = "pending", "Pending"
        VERIFIED_STUDENT = "verified_student", "Verified Student"
        VERIFIED_ALUMNI = "verified_alumni", "Verified Alumni"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.STUDENT, db_index=True)
    account_status = models.CharField(max_length=20, choices=AccountStatus.choices, default=AccountStatus.ACTIVE)
    verification_status = models.CharField(
        max_length=24, choices=VerificationStatus.choices, default=VerificationStatus.UNVERIFIED, db_index=True
    )
    email_verified = models.BooleanField(default=False)
    auth_provider = models.CharField(max_length=20, choices=AuthProvider.choices, default=AuthProvider.EMAIL)
    approval_note = models.CharField(max_length=255, blank=True, default="")
    approval_requested_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="approved_accounts"
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    @property
    def is_college_email(self) -> bool:
        from django.conf import settings

        email = (self.email or "").strip().lower()
        if "@" not in email:
            return False
        domain = email.rsplit("@", 1)[-1]
        return domain in getattr(settings, "COLLEGE_EMAIL_DOMAINS", ["mnit.ac.in"])

    def save(self, *args, **kwargs):
        self.email = (self.email or "").strip().lower()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.email} ({self.role})"


class EmailVerificationCode(models.Model):
    """Short-lived one-time code for email ownership verification or password reset."""

    class Purpose(models.TextChoices):
        VERIFY_EMAIL = "verify_email", "Verify email"
        PASSWORD_RESET = "password_reset", "Password reset"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="otp_codes")
    purpose = models.CharField(max_length=24, choices=Purpose.choices)
    code = models.CharField(max_length=6)
    used = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def issue(cls, user: User, purpose: str, ttl_minutes: int = 15) -> "EmailVerificationCode":
        cls.objects.filter(user=user, purpose=purpose, used=False).update(used=True)
        code = f"{secrets.randbelow(1_000_000):06d}"
        return cls.objects.create(
            user=user,
            purpose=purpose,
            code=code,
            expires_at=timezone.now() + timedelta(minutes=ttl_minutes),
        )

    def is_valid(self) -> bool:
        return (not self.used) and timezone.now() <= self.expires_at
