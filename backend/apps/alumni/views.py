from django.db.models import Q
from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AlumniProfile
from .serializers import AlumniProfileSerializer


class AlumniDirectoryView(generics.ListAPIView):
    serializer_class = AlumniProfileSerializer

    def get_queryset(self):
        qs = AlumniProfile.objects.select_related("user", "user__profile").prefetch_related("experiences").filter(
            user__is_active=True
        ).order_by("-user__profile__graduation_year", "user__profile__display_name")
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


class OwnAlumniProfileView(APIView):
    def get(self, request):
        obj, _ = AlumniProfile.objects.get_or_create(user=request.user)
        return Response(AlumniProfileSerializer(obj).data)

    def patch(self, request):
        obj, _ = AlumniProfile.objects.get_or_create(user=request.user)
        serializer = AlumniProfileSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
