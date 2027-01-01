from django.core.cache import cache
from django.db.models import Q
from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from common.caching import bump_cache_version, make_query_cache_key
from .models import AlumniProfile
from .serializers import AlumniProfileSerializer


class AlumniDirectoryView(generics.ListAPIView):
    serializer_class = AlumniProfileSerializer

    def get_queryset(self):
        # Show ONLY real alumni (role='alumni' or approved 'verified_alumni'), never regular students.
        qs = (
            AlumniProfile.objects.select_related("user", "user__profile")
            .prefetch_related("experiences")
            .filter(user__is_active=True)
            .filter(
                Q(user__role=User.Role.ALUMNI)
                | Q(user__verification_status=User.VerificationStatus.VERIFIED_ALUMNI)
            )
            .order_by("-user__profile__graduation_year", "user__profile__display_name")
        )
        q = self.request.query_params.get("q", "").strip()
        dept = self.request.query_params.get("department", "").strip()
        grad_year = self.request.query_params.get("graduation_year", "").strip()
        if q:
            qs = qs.filter(
                Q(user__profile__display_name__icontains=q)
                | Q(current_company__icontains=q)
                | Q(current_role__icontains=q)
                | Q(location__icontains=q)
            )
        if dept:
            qs = qs.filter(user__profile__department__icontains=dept)
        if grad_year.isdigit():
            qs = qs.filter(user__profile__graduation_year=int(grad_year))
        return qs

    def list(self, request, *args, **kwargs):
        cache_key = make_query_cache_key("alumni", request, per_user=False)
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)
        resp = super().list(request, *args, **kwargs)
        cache.set(cache_key, resp.data, timeout=300)
        return resp


class OwnAlumniProfileView(APIView):
    def get(self, request):
        # Do NOT create a blank AlumniProfile just from visiting /alumni!
        obj = AlumniProfile.objects.filter(user=request.user).first()
        if not obj:
            return Response({
                "id": "",
                "user_id": str(request.user.id),
                "display_name": getattr(getattr(request.user, "profile", None), "display_name", ""),
                "department": getattr(getattr(request.user, "profile", None), "department", ""),
                "graduation_year": getattr(getattr(request.user, "profile", None), "graduation_year", None),
                "verification_status": request.user.verification_status,
                "current_company": "",
                "current_role": "",
                "location": "",
                "linkedin_url": "",
                "career_story": "",
                "open_to_mentor": False,
                "open_to_refer": False,
                "experiences": [],
            })
        return Response(AlumniProfileSerializer(obj).data)

    def patch(self, request):
        obj, _ = AlumniProfile.objects.get_or_create(user=request.user)
        serializer = AlumniProfileSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        bump_cache_version("alumni")
        return Response(serializer.data)
