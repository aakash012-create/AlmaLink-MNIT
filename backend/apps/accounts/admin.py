from django.contrib import admin, messages
from django.utils import timezone

from .models import EmailVerificationCode, User
from .views import _issue_and_send_otp


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = (
        "email", "role", "account_status", "auth_provider",
        "verification_status", "email_verified", "is_active", "created_at",
    )
    list_filter = ("account_status", "role", "auth_provider", "verification_status", "email_verified")
    search_fields = ("email", "approval_note")
    ordering = ("-created_at",)
    actions = ("approve_selected_accounts", "reject_selected_accounts", "send_email_otp")

    @admin.action(description="Approve selected non-college accounts")
    def approve_selected_accounts(self, request, queryset):
        queryset.update(
            account_status=User.AccountStatus.ACTIVE,
            is_active=True,
            approved_by=request.user,
            approved_at=timezone.now(),
        )

    @admin.action(description="Reject selected accounts")
    def reject_selected_accounts(self, request, queryset):
        queryset.update(
            account_status=User.AccountStatus.REJECTED,
            is_active=False,
            approved_by=request.user,
            approved_at=timezone.now(),
        )

    @admin.action(description="Generate & send 6-digit email verification OTP")
    def send_email_otp(self, request, queryset):
        sent = 0
        failed = 0
        for user in queryset:
            try:
                _issue_and_send_otp(user, EmailVerificationCode.Purpose.VERIFY_EMAIL, fail_silently=False)
                sent += 1
            except Exception as exc:
                failed += 1
                self.message_user(request, f"Failed for {user.email}: {exc}", level=messages.ERROR)
        if sent:
            self.message_user(request, f"Generated and emailed 6-digit OTP to {sent} user(s).", level=messages.SUCCESS)


@admin.register(EmailVerificationCode)
class EmailVerificationCodeAdmin(admin.ModelAdmin):
    list_display = ("user", "purpose", "used", "expires_at", "created_at")
    list_filter = ("purpose", "used")
    search_fields = ("user__email",)
    readonly_fields = ("user", "purpose", "used", "expires_at", "created_at")
    exclude = ("code",)
