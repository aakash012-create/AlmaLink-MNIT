import base64
from email.message import EmailMessage
import json
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from apps.moderation.models import AuditLog, Report
from apps.profiles.models import Profile
from apps.verification.models import VerificationRequest
from common.permissions import IsModeratorOrAdmin, IsSuperAdmin
from .models import EmailVerificationCode, User
from .serializers import (
    AdminOtpSendSerializer,
    AlmaLinkTokenObtainPairSerializer,
    GoogleAuthSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PendingUserSerializer,
    RegisterSerializer,
    ResendOtpSerializer,
    UserSummarySerializer,
    VerifyEmailSerializer,
    is_college_email,
)


def _gmail_api_configured() -> bool:
    return bool(
        getattr(settings, "GMAIL_CLIENT_ID", "")
        and getattr(settings, "GMAIL_CLIENT_SECRET", "")
        and getattr(settings, "GMAIL_REFRESH_TOKEN", "")
    )


def _smtp_status() -> dict:
    if _gmail_api_configured():
        return {
            "mode": "gmail_api",
            "configured": True,
            "host": "gmail.googleapis.com",
            "port": 443,
            "from_email": getattr(settings, "DEFAULT_FROM_EMAIL", ""),
            "user_set": True,
        }
    backend = getattr(settings, "EMAIL_BACKEND", "")
    is_smtp = "smtp" in backend.lower()
    is_console = "console" in backend.lower()
    host = getattr(settings, "EMAIL_HOST", "") or ""
    user = getattr(settings, "EMAIL_HOST_USER", "") or ""
    password_set = bool(getattr(settings, "EMAIL_HOST_PASSWORD", ""))
    configured = bool(is_smtp and host and user and password_set)
    return {
        "mode": "smtp" if is_smtp else ("console" if is_console else "other"),
        "configured": configured,
        "host": host,
        "port": getattr(settings, "EMAIL_PORT", 587),
        "from_email": getattr(settings, "DEFAULT_FROM_EMAIL", ""),
        "user_set": bool(user),
    }


def _send_via_gmail_api(to_email: str, subject: str, message: str) -> None:
    """Send an email directly from the owner's Gmail account over HTTPS (port 443)."""
    token_data = urlencode({
        "client_id": settings.GMAIL_CLIENT_ID,
        "client_secret": settings.GMAIL_CLIENT_SECRET,
        "refresh_token": settings.GMAIL_REFRESH_TOKEN,
        "grant_type": "refresh_token",
    }).encode("utf-8")
    token_req = Request(
        "https://oauth2.googleapis.com/token",
        data=token_data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urlopen(token_req, timeout=10) as resp:
            tokens = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")[:240]
        raise RuntimeError(f"Gmail OAuth token refresh failed ({exc.code}): {body}") from exc

    access_token = tokens.get("access_token")
    if not access_token:
        raise RuntimeError("Gmail OAuth token response did not include access_token.")

    msg = EmailMessage()
    msg["To"] = to_email
    if settings.DEFAULT_FROM_EMAIL:
        msg["From"] = settings.DEFAULT_FROM_EMAIL
    msg["Subject"] = subject
    msg.set_content(message)
    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")

    send_req = Request(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        data=json.dumps({"raw": raw}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(send_req, timeout=10) as resp:
            resp.read()
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")[:240]
        raise RuntimeError(f"Gmail API send failed ({exc.code}): {body}") from exc


def _send_email_message(to_email: str, subject: str, message: str, *, fail_silently: bool = True) -> None:
    if _gmail_api_configured():
        try:
            _send_via_gmail_api(to_email, subject, message)
        except Exception:
            if not fail_silently:
                raise
        return
    send_mail(
        subject=subject,
        message=message,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[to_email],
        fail_silently=fail_silently,
    )


def _issue_and_send_otp(user: User, purpose: str, *, fail_silently: bool = True) -> EmailVerificationCode:
    otp = EmailVerificationCode.issue(user, purpose)
    if purpose == EmailVerificationCode.Purpose.PASSWORD_RESET:
        subject = "AlmaLink MNIT password reset code"
        message = (
            f"Your AlmaLink MNIT 6-digit password reset code is: {otp.code}\n\n"
            "This code expires in 15 minutes. If you did not request it, ignore this email."
        )
    else:
        subject = "Verify your AlmaLink MNIT email"
        message = (
            f"Your AlmaLink MNIT 6-digit verification OTP is: {otp.code}\n\n"
            "This code expires in 15 minutes. Enter it in the app to verify your email address."
        )
    _send_email_message(user.email, subject, message, fail_silently=fail_silently)
    return otp


def _issue_tokens(user: User) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def _allowed_domains_label() -> str:
    return ", ".join(f"@{d}" for d in settings.COLLEGE_EMAIL_DOMAINS)


def verify_google_id_token(id_token: str) -> dict:
    """Verify a Google Identity Services ID token against Google's tokeninfo endpoint."""
    allowed_client_ids = getattr(settings, "GOOGLE_OAUTH_CLIENT_IDS", [])
    if not allowed_client_ids:
        raise RuntimeError("GOOGLE_OAUTH_NOT_CONFIGURED")

    url = "https://oauth2.googleapis.com/tokeninfo?" + urlencode({"id_token": id_token})
    try:
        with urlopen(url, timeout=8) as resp:
            claims = json.loads(resp.read().decode("utf-8"))
    except (URLError, ValueError, TimeoutError) as exc:
        raise ValueError("Unable to verify Google token.") from exc

    issuer = claims.get("iss", "")
    audience = claims.get("aud", "")
    email = (claims.get("email") or "").strip().lower()
    email_verified = str(claims.get("email_verified", "")).lower() == "true"
    exp = int(claims.get("exp") or 0)

    if issuer not in ("https://accounts.google.com", "accounts.google.com"):
        raise ValueError("Invalid Google token issuer.")
    if audience not in allowed_client_ids:
        raise ValueError("Google token audience does not match this app.")
    if not email or not email_verified:
        raise ValueError("Google account email must be verified.")
    if exp and exp < int(time.time()):
        raise ValueError("Google token has expired.")

    return {
        "email": email,
        "name": (claims.get("name") or "").strip(),
        "picture": (claims.get("picture") or "").strip(),
        "hd": (claims.get("hd") or "").strip().lower(),
    }


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        college = is_college_email(data["email"])

        with transaction.atomic():
            academic_status = "alumni" if data["role"] == User.Role.ALUMNI else (
                "postgraduate" if data["role"] == User.Role.POSTGRADUATE else "student"
            )
            user = User.objects.create_user(
                email=data["email"],
                password=data["password"],
                role=data["role"],
                auth_provider=User.AuthProvider.EMAIL,
                account_status=User.AccountStatus.PENDING_EMAIL,
                is_active=False,
                email_verified=False,
                verification_status=(
                    User.VerificationStatus.UNVERIFIED if college else User.VerificationStatus.PENDING
                ),
                approval_note="" if college else data.get("approval_note", "").strip(),
                approval_requested_at=None,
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

        if otp:
            _send_email_message(
                user.email,
                "Verify your AlmaLink MNIT email",
                f"Your AlmaLink MNIT 6-digit verification OTP is: {otp.code}\n\nThis code expires in 15 minutes.",
                fail_silently=True,
            )

        payload = {
            "user": UserSummarySerializer(user).data,
            "tokens": None,
            "is_college_email": college,
            "requires_email_otp": True,
            "requires_owner_approval": not college,
            "message": (
                "We sent a 6-digit OTP to your college email. Enter it to verify and activate your account."
                if college
                else (
                    f"We sent a 6-digit OTP to {user.email}. Verify your email first — "
                    f"after verification, your request will be sent to the app owner for approval."
                )
            ),
        }
        return Response(payload, status=status.HTTP_201_CREATED)


class GoogleAuthView(APIView):
    """Sign in or sign up via Google ID token with college-domain approval enforcement."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = GoogleAuthSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            claims = verify_google_id_token(data["id_token"])
        except RuntimeError:
            return Response(
                {
                    "detail": (
                        "Google Sign-In is not configured on the server yet. "
                        "Set GOOGLE_OAUTH_CLIENT_ID in backend/.env and NEXT_PUBLIC_GOOGLE_CLIENT_ID in web/.env.local."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_401_UNAUTHORIZED)

        email = claims["email"]
        college = is_college_email(email)
        user = User.objects.filter(email=email).first()

        if user:
            if user.account_status == User.AccountStatus.PENDING_APPROVAL:
                return Response(
                    {
                        "detail": "Your account uses a non-college email and is waiting for approval from the app owner.",
                        "requires_owner_approval": True,
                        "is_college_email": college,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            if user.account_status == User.AccountStatus.REJECTED:
                return Response(
                    {"detail": "Your access request was rejected by the app owner."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if user.account_status in (User.AccountStatus.SUSPENDED, User.AccountStatus.DELETED) or not user.is_active:
                return Response({"detail": "Your account is inactive or suspended."}, status=status.HTTP_403_FORBIDDEN)

            if not user.email_verified:
                user.email_verified = True
                user.save(update_fields=["email_verified", "updated_at"])

            return Response(
                {
                    "user": UserSummarySerializer(user).data,
                    "tokens": _issue_tokens(user),
                    "is_college_email": college,
                    "requires_owner_approval": False,
                    "is_new_user": False,
                },
                status=status.HTTP_200_OK,
            )

        with transaction.atomic():
            academic_status = "alumni" if data["role"] == User.Role.ALUMNI else (
                "postgraduate" if data["role"] == User.Role.POSTGRADUATE else "student"
            )
            user = User.objects.create_user(
                email=email,
                password=None,
                role=data["role"],
                auth_provider=User.AuthProvider.GOOGLE,
                email_verified=True,
                account_status=User.AccountStatus.ACTIVE if college else User.AccountStatus.PENDING_APPROVAL,
                is_active=college,
                verification_status=(
                    User.VerificationStatus.UNVERIFIED if college else User.VerificationStatus.PENDING
                ),
                approval_note="" if college else data.get("approval_note", "").strip(),
                approval_requested_at=None if college else timezone.now(),
            )
            user.set_unusable_password()
            user.save(update_fields=["password"])
            Profile.objects.create(
                user=user,
                display_name=(data.get("display_name") or claims.get("name") or email.split("@")[0]).strip()[:120],
                department=data.get("department", "").strip(),
                degree=data.get("degree", "B.Tech").strip(),
                admission_year=data.get("admission_year"),
                graduation_year=data.get("graduation_year"),
                academic_status=academic_status,
            )
            if not college:
                AuditLog.objects.create(
                    actor=user,
                    action="non_college_google_signup_requested",
                    target_type="User",
                    target_id=str(user.id),
                    reason=user.approval_note or "Non-college Google signup",
                )

        if college:
            return Response(
                {
                    "user": UserSummarySerializer(user).data,
                    "tokens": _issue_tokens(user),
                    "is_college_email": True,
                    "requires_owner_approval": False,
                    "is_new_user": True,
                    "message": "Signed in with your verified college Google account.",
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(
            {
                "user": UserSummarySerializer(user).data,
                "tokens": None,
                "is_college_email": False,
                "requires_owner_approval": True,
                "is_new_user": True,
                "message": (
                    f"Only {_allowed_domains_label()} Google accounts get instant access. "
                    "Your request has been sent to the app owner for approval."
                ),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(TokenObtainPairView):
    serializer_class = AlmaLinkTokenObtainPairSerializer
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


class ResendEmailOtpView(APIView):
    """Allow any user to request a fresh random 6-digit email verification OTP."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = ResendOtpSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = User.objects.filter(email=email).first()
        if user and not user.email_verified and user.account_status not in (
            User.AccountStatus.DELETED, User.AccountStatus.REJECTED, User.AccountStatus.SUSPENDED
        ):
            _issue_and_send_otp(user, EmailVerificationCode.Purpose.VERIFY_EMAIL, fail_silently=True)
        return Response({
            "detail": "If an unverified account exists for that email, a fresh 6-digit OTP has been sent."
        })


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
        with transaction.atomic():
            otp.used = True
            otp.save(update_fields=["used"])
            user.email_verified = True
            college = is_college_email(user.email)
            tokens = None
            requires_owner_approval = False

            if user.account_status == User.AccountStatus.PENDING_EMAIL:
                if college:
                    user.account_status = User.AccountStatus.ACTIVE
                    user.is_active = True
                    user.save(update_fields=["email_verified", "account_status", "is_active", "updated_at"])
                    tokens = _issue_tokens(user)
                    detail = "Email verified! Your account is now active."
                else:
                    user.account_status = User.AccountStatus.PENDING_APPROVAL
                    user.is_active = False
                    user.approval_requested_at = timezone.now()
                    user.save(update_fields=["email_verified", "account_status", "is_active", "approval_requested_at", "updated_at"])
                    AuditLog.objects.create(
                        actor=user,
                        action="non_college_signup_requested",
                        target_type="User",
                        target_id=str(user.id),
                        reason=user.approval_note or "Non-college email signup (OTP verified)",
                    )
                    requires_owner_approval = True
                    detail = (
                        f"Email verified! Because this is not a {_allowed_domains_label()} email, "
                        "your request has now been sent to the app owner for approval."
                    )
            else:
                user.save(update_fields=["email_verified", "updated_at"])
                detail = "Email verified."
                if user.account_status == User.AccountStatus.PENDING_APPROVAL:
                    requires_owner_approval = True
                elif user.is_active and user.account_status == User.AccountStatus.ACTIVE:
                    tokens = _issue_tokens(user)

        if requires_owner_approval and not college:
            _send_email_message(
                user.email,
                "AlmaLink MNIT email verified — awaiting owner approval",
                (
                    "Your email address has been verified via OTP. "
                    "Your non-college access request is now waiting for approval from the app owner. "
                    "We will email you once your account is approved."
                ),
                fail_silently=True,
            )

        return Response({
            "detail": detail,
            "user": UserSummarySerializer(user).data,
            "tokens": tokens,
            "is_college_email": college,
            "requires_owner_approval": requires_owner_approval,
        })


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
            _issue_and_send_otp(user, EmailVerificationCode.Purpose.PASSWORD_RESET, fail_silently=True)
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


class AuthConfigView(APIView):
    """Public auth configuration (allowed college domains and whether Google OAuth is configured)."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response({
            "college_email_domains": settings.COLLEGE_EMAIL_DOMAINS,
            "google_oauth_enabled": bool(getattr(settings, "GOOGLE_OAUTH_CLIENT_IDS", [])),
        })


class OwnerApprovalQueueView(generics.ListAPIView):
    """Owner-only queue of non-college accounts waiting for approval (or filtered by status)."""

    permission_classes = [IsSuperAdmin]
    serializer_class = PendingUserSerializer

    def get_queryset(self):
        status_filter = (self.request.query_params.get("status") or User.AccountStatus.PENDING_APPROVAL).strip()
        qs = User.objects.select_related("profile").order_by("-approval_requested_at", "-created_at")
        if status_filter == "all":
            return qs
        return qs.filter(account_status=status_filter)


class OwnerApprovalDecisionView(APIView):
    """Owner-only endpoint to approve or reject a non-college access request."""

    permission_classes = [IsSuperAdmin]

    def post(self, request, pk):
        decision = (request.data.get("decision") or "").strip().lower()
        note = (request.data.get("note") or "").strip()[:255]
        if decision not in ("approve", "reject"):
            return Response({"detail": "decision must be 'approve' or 'reject'."}, status=status.HTTP_400_BAD_REQUEST)

        target = get_object_or_404(User, pk=pk)
        if target.is_superuser and target.id != request.user.id:
            return Response({"detail": "Cannot modify another superuser account."}, status=status.HTTP_403_FORBIDDEN)

        with transaction.atomic():
            if decision == "approve":
                target.account_status = User.AccountStatus.ACTIVE
                target.is_active = True
                target.approved_by = request.user
                target.approved_at = timezone.now()
                if note:
                    target.approval_note = note
                target.save(update_fields=["account_status", "is_active", "approved_by", "approved_at", "approval_note", "updated_at"])
                AuditLog.objects.create(
                    actor=request.user,
                    action="owner_account_approved",
                    target_type="User",
                    target_id=str(target.id),
                    reason=note or f"Approved {target.email}",
                )
            else:
                target.account_status = User.AccountStatus.REJECTED
                target.is_active = False
                target.approved_by = request.user
                target.approved_at = timezone.now()
                if note:
                    target.approval_note = note
                target.save(update_fields=["account_status", "is_active", "approved_by", "approved_at", "approval_note", "updated_at"])
                AuditLog.objects.create(
                    actor=request.user,
                    action="owner_account_rejected",
                    target_type="User",
                    target_id=str(target.id),
                    reason=note or f"Rejected {target.email}",
                )

        _send_email_message(
            target.email,
            (
                "Your AlmaLink MNIT account is approved"
                if decision == "approve"
                else "Update on your AlmaLink MNIT access request"
            ),
            (
                "The app owner has approved your account. You can now sign in to AlmaLink MNIT."
                if decision == "approve"
                else "Your non-college email access request was not approved by the app owner."
                + (f" Note: {note}" if note else "")
            ),
            fail_silently=True,
        )
        return Response(PendingUserSerializer(target).data)


class AdminOverviewView(APIView):
    """Summary KPI counts for the Owner & Trust Dashboard."""

    permission_classes = [IsModeratorOrAdmin]

    def get(self, request):
        users = User.objects.all()
        college_count = sum(1 for u in users.only("email") if u.is_college_email)
        return Response({
            "pending_approvals": users.filter(account_status=User.AccountStatus.PENDING_APPROVAL).count(),
            "rejected_users": users.filter(account_status=User.AccountStatus.REJECTED).count(),
            "active_users": users.filter(account_status=User.AccountStatus.ACTIVE, is_active=True).count(),
            "total_users": users.count(),
            "college_email_users": college_count,
            "pending_verifications": VerificationRequest.objects.filter(status="pending").count(),
            "open_reports": Report.objects.filter(status="open").count(),
            "college_email_domains": settings.COLLEGE_EMAIL_DOMAINS,
            "google_oauth_enabled": bool(getattr(settings, "GOOGLE_OAUTH_CLIENT_IDS", [])),
            "email_delivery": _smtp_status(),
        })


class AdminOtpOverviewView(APIView):
    """Owner-only email OTP status and recent OTP activity metadata (never exposes plaintext codes)."""

    permission_classes = [IsSuperAdmin]

    def get(self, request):
        now = timezone.now()
        codes = EmailVerificationCode.objects.select_related("user").order_by("-created_at")[:50]
        rows = [
            {
                "id": str(c.id),
                "user_email": c.user.email,
                "email_verified": c.user.email_verified,
                "purpose": c.purpose,
                "used": c.used,
                "status": "used" if c.used else ("expired" if now > c.expires_at else "active"),
                "expires_at": c.expires_at.isoformat(),
                "created_at": c.created_at.isoformat(),
            }
            for c in codes
        ]
        return Response({
            "email_delivery": _smtp_status(),
            "recent_codes": rows,
        })


class AdminOtpSendView(APIView):
    """Owner-only endpoint to generate a random 6-digit OTP and email it to a user."""

    permission_classes = [IsSuperAdmin]

    def post(self, request):
        serializer = AdminOtpSendSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        purpose = serializer.validated_data["purpose"]
        user = User.objects.filter(email=email).first()
        if not user:
            return Response({"detail": f"No user found with email {email}."}, status=status.HTTP_404_NOT_FOUND)

        delivery = _smtp_status()
        try:
            otp = _issue_and_send_otp(user, purpose, fail_silently=False)
        except Exception as exc:
            return Response(
                {
                    "detail": (
                        f"OTP generated, but sending email failed ({type(exc).__name__}: {exc}). "
                        "Check EMAIL_BACKEND, EMAIL_HOST, EMAIL_PORT, EMAIL_HOST_USER, EMAIL_HOST_PASSWORD, and DEFAULT_FROM_EMAIL on Render."
                    ),
                    "email_delivery": delivery,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        AuditLog.objects.create(
            actor=request.user,
            action="admin_otp_sent",
            target_type="User",
            target_id=str(user.id),
            reason=f"{purpose} via {delivery['mode']}",
        )
        msg = (
            f"Fresh 6-digit OTP generated and sent to {user.email}."
            if delivery["configured"]
            else f"Fresh 6-digit OTP generated for {user.email}, but EMAIL_BACKEND is in '{delivery['mode']}' mode (no real email sent — configure SMTP env vars on Render)."
        )
        return Response({
            "detail": msg,
            "email": user.email,
            "purpose": purpose,
            "expires_at": otp.expires_at.isoformat(),
            "email_delivery": delivery,
        })


class AdminOtpVerifyView(APIView):
    """Owner-only endpoint to verify a user's 6-digit email verification OTP."""

    permission_classes = [IsSuperAdmin]

    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        code = serializer.validated_data["code"].strip()
        user = User.objects.filter(email=email).first()
        if not user:
            return Response({"detail": f"No user found with email {email}."}, status=status.HTTP_404_NOT_FOUND)

        otp = EmailVerificationCode.objects.filter(
            user=user, purpose=EmailVerificationCode.Purpose.VERIFY_EMAIL, code=code, used=False
        ).order_by("-created_at").first()
        if not otp or not otp.is_valid():
            return Response({"detail": "Invalid or expired 6-digit OTP code."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            otp.used = True
            otp.save(update_fields=["used"])
            user.email_verified = True
            user.save(update_fields=["email_verified", "updated_at"])
            AuditLog.objects.create(
                actor=request.user,
                action="admin_otp_verified",
                target_type="User",
                target_id=str(user.id),
                reason="Verified 6-digit OTP from owner dashboard",
            )

        return Response({
            "detail": f"{user.email} verified successfully.",
            "user": UserSummarySerializer(user).data,
        })
