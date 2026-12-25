from django.contrib import admin
from django.utils import timezone

from .models import EmailVerificationCode, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = (
        "email", "role", "account_status", "auth_provider",
        "verification_status", "email_verified", "is_active", "created_at",
    )
    list_filter = ("account_status", "role", "auth_provider", "verification_status", "email_verified")
    search_fields = ("email", "approval_note")
    ordering = ("-created_at",)
    actions = ("approve_selected_accounts", "reject_selected_accounts")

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


@admin.register(EmailVerificationCode)
class EmailVerificationCodeAdmin(admin.ModelAdmin):
    list_display = ("user", "purpose", "used", "expires_at", "created_at")
    list_filter = ("purpose", "used")
