"""Shared authorization & anti-IDOR permission classes (Blueprint Pages 3 & 11)."""
from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsModeratorOrAdmin(BasePermission):
    """Allow access only to active moderators or super administrators."""

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and (user.role in ("moderator", "admin") or user.is_superuser))


class IsSuperAdmin(BasePermission):
    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and (user.role == "admin" or user.is_superuser))


class IsOwnerOrReadOnly(BasePermission):
    """Allow reads to authenticated users and writes only to resource owner or staff."""

    def has_object_permission(self, request, view, obj) -> bool:
        if request.method in SAFE_METHODS:
            return True
        owner = getattr(obj, "author", None) or getattr(obj, "owner", None) or getattr(obj, "user", None) or getattr(obj, "seller", None) or getattr(obj, "reporter", None)
        return bool(owner == request.user or request.user.role in ("moderator", "admin") or request.user.is_superuser)


class IsVerifiedMember(BasePermission):
    """Restrict sensitive community actions to verified students, PG scholars, alumni, or staff."""

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role in ("moderator", "admin") or user.is_superuser:
            return True
        return user.verification_status in ("verified_student", "verified_alumni")
