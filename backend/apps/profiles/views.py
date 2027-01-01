import mimetypes
import os

from django.db.models import Q
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.connections.models import Block
from common.storage import upload_media_with_overflow
from .models import Profile
from .serializers import OwnProfileSerializer, PublicProfileSerializer

AVATAR_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_AVATAR_BYTES = 5 * 1024 * 1024  # 5 MB


class OwnProfileView(APIView):
    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user, defaults={"display_name": request.user.email.split("@")[0]})
        return Response(OwnProfileSerializer(profile, context={"request": request}).data)

    def patch(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user, defaults={"display_name": request.user.email.split("@")[0]})
        serializer = OwnProfileSerializer(profile, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class OwnAvatarUploadView(APIView):
    """Upload, replace, or remove the caller's profile avatar image."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get("avatar")
        if not upload:
            raise ValidationError("Please attach an avatar image file (.jpg, .png, .webp).")
        if upload.size > MAX_AVATAR_BYTES:
            raise ValidationError("Avatar image must be 5 MB or less.")
        ext = os.path.splitext(upload.name or "")[1].lower()
        ctype = (getattr(upload, "content_type", "") or "").lower()
        if ext not in AVATAR_EXTS or (ctype and (not ctype.startswith("image/") or ctype in ("image/svg+xml", "image/gif"))):
            raise ValidationError("Only .jpg, .jpeg, .png, and .webp avatar images are allowed.")

        profile, _ = Profile.objects.get_or_create(
            user=request.user, defaults={"display_name": request.user.email.split("@")[0]}
        )
        old_file = profile.avatar_file
        secure_url = upload_media_with_overflow(upload, folder="almalink_mnit/avatars", resource_type="image")
        if secure_url:
            profile.avatar_url = secure_url
            profile.avatar_file = None
            profile.avatar_key = secure_url[:255]
        else:
            profile.avatar_url = ""
            profile.avatar_file = upload
            profile.avatar_key = os.path.basename(upload.name or "avatar")[:255]
        profile.save(update_fields=["avatar_url", "avatar_file", "avatar_key", "updated_at"])
        if old_file and old_file.name != getattr(profile.avatar_file, "name", ""):
            try:
                old_file.delete(save=False)
            except Exception:
                pass
        return Response(OwnProfileSerializer(profile, context={"request": request}).data, status=status.HTTP_200_OK)

    def delete(self, request):
        profile, _ = Profile.objects.get_or_create(
            user=request.user, defaults={"display_name": request.user.email.split("@")[0]}
        )
        if profile.avatar_file:
            try:
                profile.avatar_file.delete(save=False)
            except Exception:
                pass
        profile.avatar_file = None
        profile.avatar_url = ""
        profile.avatar_key = ""
        profile.save(update_fields=["avatar_file", "avatar_url", "avatar_key", "updated_at"])
        return Response(OwnProfileSerializer(profile, context={"request": request}).data, status=status.HTTP_200_OK)


class ProfileAvatarStreamView(APIView):
    """Serve a locally stored profile avatar image."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, user_id):
        profile = get_object_or_404(Profile, user_id=user_id)
        if not profile.avatar_file:
            raise Http404("Avatar not available.")
        try:
            path = profile.avatar_file.path
        except ValueError as exc:
            raise Http404("Avatar path unavailable.") from exc
        if not os.path.exists(path):
            raise Http404("Avatar file not found.")
        guessed, _ = mimetypes.guess_type(path)
        resp = FileResponse(open(path, "rb"), content_type=guessed or "image/jpeg")
        resp["Cache-Control"] = "public, max-age=86400"
        return resp


class UserDirectoryView(generics.ListAPIView):
    """Searchable student & community directory respecting privacy and block lists."""

    serializer_class = PublicProfileSerializer

    def get_queryset(self):
        me = self.request.user
        blocked_ids = set(Block.objects.filter(blocker=me).values_list("blocked_id", flat=True))
        blocked_by_ids = set(Block.objects.filter(blocked=me).values_list("blocker_id", flat=True))
        qs = (
            Profile.objects.select_related("user")
            .filter(user__is_active=True)
            .exclude(user_id__in=(blocked_ids | blocked_by_ids))
            .exclude(Q(profile_visibility=Profile.Visibility.PRIVATE) & ~Q(user=me))
            .order_by("display_name")
        )
        q = self.request.query_params.get("q", "").strip()
        department = self.request.query_params.get("department", "").strip()
        year = self.request.query_params.get("year", "").strip()
        status_param = self.request.query_params.get("academic_status", "").strip()
        skill = self.request.query_params.get("skill", "").strip()
        if q:
            qs = qs.filter(Q(display_name__icontains=q) | Q(headline__icontains=q) | Q(department__icontains=q) | Q(bio__icontains=q))
        if department:
            qs = qs.filter(department__icontains=department)
        if year.isdigit():
            qs = qs.filter(Q(admission_year=int(year)) | Q(graduation_year=int(year)))
        if status_param:
            qs = qs.filter(academic_status=status_param)
        if skill:
            qs = [p for p in qs if any(skill.lower() in s.lower() for s in (p.skills or []))]
        return qs


class PublicProfileDetailView(generics.RetrieveAPIView):
    serializer_class = PublicProfileSerializer
    lookup_field = "user_id"

    def get_queryset(self):
        me = self.request.user
        blocked = set(Block.objects.filter(blocker=me).values_list("blocked_id", flat=True)) | set(
            Block.objects.filter(blocked=me).values_list("blocker_id", flat=True)
        )
        return Profile.objects.select_related("user").filter(user__is_active=True).exclude(user_id__in=blocked)

    def retrieve(self, request, *args, **kwargs):
        obj = self.get_object()
        if obj.profile_visibility == Profile.Visibility.PRIVATE and obj.user != request.user:
            return Response({"detail": "This profile is private."}, status=status.HTTP_403_FORBIDDEN)
        return Response(self.get_serializer(obj).data)
