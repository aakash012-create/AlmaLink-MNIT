from django.db.models import Q
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.connections.models import Block
from .models import Profile
from .serializers import OwnProfileSerializer, PublicProfileSerializer


class OwnProfileView(APIView):
    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user, defaults={"display_name": request.user.email.split("@")[0]})
        return Response(OwnProfileSerializer(profile).data)

    def patch(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user, defaults={"display_name": request.user.email.split("@")[0]})
        serializer = OwnProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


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
