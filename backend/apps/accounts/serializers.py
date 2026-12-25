from django.contrib.auth import password_validation
from rest_framework import serializers

from .models import User


class UserSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "role", "account_status", "verification_status", "email_verified", "created_at")
        read_only_fields = fields


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    display_name = serializers.CharField(max_length=120)
    department = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    degree = serializers.CharField(max_length=60, required=False, allow_blank=True, default="B.Tech")
    admission_year = serializers.IntegerField(min_value=1963, max_value=2035, required=False, allow_null=True)
    graduation_year = serializers.IntegerField(min_value=1963, max_value=2040, required=False, allow_null=True)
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


class VerifyEmailSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_new_password(self, value: str) -> str:
        password_validation.validate_password(value)
        return value
