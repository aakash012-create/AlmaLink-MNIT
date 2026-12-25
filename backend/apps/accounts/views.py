from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from apps.profiles.models import Profile
from .models import EmailVerificationCode, User
from .serializers import (
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    UserSummarySerializer,
    VerifyEmailSerializer,
)


def _issue_tokens(user: User) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            academic_status = "alumni" if data["role"] == User.Role.ALUMNI else (
                "postgraduate" if data["role"] == User.Role.POSTGRADUATE else "student"
            )
            user = User.objects.create_user(
                email=data["email"],
                password=data["password"],
                role=data["role"],
                verification_status=User.VerificationStatus.UNVERIFIED,
            )
            Profile.objects.create(
                user=user,
                display_name=data["display_name"].strip(),
                department=data.get("department", "").strip(),
                degree=data.get("degree", "B.Tech").strip(),
                admission_year=data.get("admission_year"),
                graduation_year=data.get("graduation_year"),
                academic_status=academic_status,
            )
            otp = EmailVerificationCode.issue(user, EmailVerificationCode.Purpose.VERIFY_EMAIL)

        send_mail(
            subject="Verify your AlmaLink MNIT email",
            message=f"Your AlmaLink MNIT verification code is {otp.code}. It expires in 15 minutes.",
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=True,
        )
        payload = {
            "user": UserSummarySerializer(user).data,
            "tokens": _issue_tokens(user),
            "message": "Account created. Check your email for the 6-digit verification code.",
        }
        return Response(payload, status=status.HTTP_201_CREATED)


class LoginView(TokenObtainPairView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class RefreshView(TokenRefreshView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class LogoutView(APIView):
    def post(self, request):
        refresh_token = request.data.get("refresh")
        if refresh_token:
            try:
                RefreshToken(refresh_token).blacklist()
            except Exception:
                pass
        return Response({"detail": "Signed out."}, status=status.HTTP_200_OK)


class VerifyEmailView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        code = serializer.validated_data["code"]
        user = User.objects.filter(email=email).first()
        if not user:
            return Response({"detail": "Invalid verification code."}, status=status.HTTP_400_BAD_REQUEST)
        otp = EmailVerificationCode.objects.filter(
            user=user, purpose=EmailVerificationCode.Purpose.VERIFY_EMAIL, code=code, used=False
        ).order_by("-created_at").first()
        if not otp or not otp.is_valid():
            return Response({"detail": "Invalid or expired verification code."}, status=status.HTTP_400_BAD_REQUEST)
        otp.used = True
        otp.save(update_fields=["used"])
        user.email_verified = True
        user.save(update_fields=["email_verified"])
        return Response({"detail": "Email verified.", "user": UserSummarySerializer(user).data})


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(email=serializer.validated_data["email"].strip().lower()).first()
        payload = {"detail": "If an account exists for that email, a reset code has been sent."}
        if user:
            otp = EmailVerificationCode.issue(user, EmailVerificationCode.Purpose.PASSWORD_RESET)
            send_mail(
                subject="AlmaLink MNIT password reset code",
                message=f"Your AlmaLink MNIT password reset code is {otp.code}. It expires in 15 minutes.",
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
        return Response(payload)


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(email=serializer.validated_data["email"].strip().lower()).first()
        if not user:
            return Response({"detail": "Invalid reset code."}, status=status.HTTP_400_BAD_REQUEST)
        otp = EmailVerificationCode.objects.filter(
            user=user, purpose=EmailVerificationCode.Purpose.PASSWORD_RESET, code=serializer.validated_data["code"], used=False
        ).order_by("-created_at").first()
        if not otp or not otp.is_valid():
            return Response({"detail": "Invalid or expired reset code."}, status=status.HTTP_400_BAD_REQUEST)
        otp.used = True
        otp.save(update_fields=["used"])
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password"])
        return Response({"detail": "Password updated successfully."})


class MeView(APIView):
    def get(self, request):
        return Response(UserSummarySerializer(request.user).data)

    def delete(self, request):
        """Soft-delete account per Blueprint privacy & DPDP account deletion baseline."""
        user = request.user
        user.account_status = User.AccountStatus.DELETED
        user.is_active = False
        user.save(update_fields=["account_status", "is_active", "updated_at"])
        return Response({"detail": "Account deactivated and scheduled for deletion."})
