from django.conf import settings
from django.contrib.auth import password_validation
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import User


def is_college_email(email: str) -> bool:
    normalized = (email or "").strip().lower()
    if "@" not in normalized:
        return False
    domain = normalized.rsplit("@", 1)[-1]
    return domain in getattr(settings, "COLLEGE_EMAIL_DOMAINS", ["mnit.ac.in"])


class UserSummarySerializer(serializers.ModelSerializer):
    is_college_email = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = (
            "id", "email", "role", "account_status", "verification_status",
            "email_verified", "is_superuser", "is_college_email", "auth_provider",
            "approval_note", "approval_requested_at", "approved_at", "created_at",
        )
        read_only_fields = fields


class PendingUserSerializer(serializers.ModelSerializer):
    display_name = serializers.SerializerMethodField()
    department = serializers.SerializerMethodField()
    degree = serializers.SerializerMethodField()
    admission_year = serializers.SerializerMethodField()
    is_college_email = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = (
            "id", "email", "role", "account_status", "verification_status",
            "email_verified", "is_college_email", "auth_provider",
            "approval_note", "approval_requested_at", "approved_at", "created_at",
            "display_name", "department", "degree", "admission_year",
        )
        read_only_fields = fields

    def _prof(self, obj):
        return getattr(obj, "profile", None)

    def get_display_name(self, obj) -> str:
        prof = self._prof(obj)
        return prof.display_name if prof else obj.email.split("@")[0]

    def get_department(self, obj) -> str:
        prof = self._prof(obj)
        return prof.department if prof else ""

    def get_degree(self, obj) -> str:
        prof = self._prof(obj)
        return prof.degree if prof else ""

    def get_admission_year(self, obj):
        prof = self._prof(obj)
        return prof.admission_year if prof else None


class AlmaLinkTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Enforce owner approval status on password login without leaking user existence."""

    def validate(self, attrs):
        email = (attrs.get(self.username_field) or "").strip().lower()
        password = attrs.get("password") or ""
        attrs[self.username_field] = email

        user = User.objects.filter(email=email).first()
        if user and user.check_password(password):
            if user.account_status == User.AccountStatus.PENDING_EMAIL or (
                not user.email_verified and user.auth_provider == User.AuthProvider.EMAIL
            ):
                raise PermissionDenied(
                    "Please verify your email with the 6-digit OTP before signing in."
                )
            if user.account_status == User.AccountStatus.PENDING_APPROVAL:
                raise PermissionDenied(
                    "Your account uses a non-college email and is waiting for approval from the app owner."
                )
            if user.account_status == User.AccountStatus.REJECTED:
                raise PermissionDenied("Your access request was rejected by the app owner.")
            if user.account_status in (User.AccountStatus.SUSPENDED, User.AccountStatus.DELETED) or not user.is_active:
                raise PermissionDenied("Your account is inactive or suspended.")

        return super().validate(attrs)


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    display_name = serializers.CharField(max_length=120)
    department = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    degree = serializers.CharField(max_length=60, required=False, allow_blank=True, default="B.Tech")
    admission_year = serializers.IntegerField(min_value=1963, max_value=2035, required=False, allow_null=True)
    graduation_year = serializers.IntegerField(min_value=1963, max_value=2040, required=False, allow_null=True)
    approval_note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    role = serializers.ChoiceField(
        choices=[User.Role.STUDENT, User.Role.POSTGRADUATE, User.Role.ALUMNI],
        default=User.Role.STUDENT,
    )

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email=normalized).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return normalized

    def validate_password(self, value: str) -> str:
        password_validation.validate_password(value)
        return value


class GoogleAuthSerializer(serializers.Serializer):
    id_token = serializers.CharField(write_only=True)
    display_name = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    department = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    degree = serializers.CharField(max_length=60, required=False, allow_blank=True, default="B.Tech")
    admission_year = serializers.IntegerField(min_value=1963, max_value=2035, required=False, allow_null=True)
    graduation_year = serializers.IntegerField(min_value=1963, max_value=2040, required=False, allow_null=True)
    approval_note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    role = serializers.ChoiceField(
        choices=[User.Role.STUDENT, User.Role.POSTGRADUATE, User.Role.ALUMNI],
        default=User.Role.STUDENT,
    )


class VerifyEmailSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)


class ResendOtpSerializer(serializers.Serializer):
    email = serializers.EmailField()


class AdminOtpSendSerializer(serializers.Serializer):
    email = serializers.EmailField()
    purpose = serializers.ChoiceField(
        choices=[("verify_email", "Verify email"), ("password_reset", "Password reset")],
        default="verify_email",
    )


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_new_password(self, value: str) -> str:
        password_validation.validate_password(value)
        return value
