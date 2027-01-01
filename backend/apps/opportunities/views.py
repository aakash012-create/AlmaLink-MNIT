from django.core.cache import cache
from django.db.models import Q
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from common.caching import bump_cache_version, make_query_cache_key
from .models import Application, Opportunity, OpportunityBookmark
from .serializers import ApplicationSerializer, OpportunitySerializer


class OpportunityListCreateView(generics.ListCreateAPIView):
    serializer_class = OpportunitySerializer

    def get_queryset(self):
        qs = (
            Opportunity.objects.select_related("creator__profile")
            .prefetch_related("bookmarks", "applications")
            .filter(is_active=True)
        )
        cat = self.request.query_params.get("category")
        q = self.request.query_params.get("q", "").strip()
        saved = self.request.query_params.get("saved")
        if cat:
            qs = qs.filter(category=cat)
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(organization__icontains=q) | Q(description__icontains=q))
        if saved == "true":
            qs = qs.filter(bookmarks__user=self.request.user)
        return qs

    def list(self, request, *args, **kwargs):
        cache_key = make_query_cache_key("opportunities", request, per_user=True)
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)
        resp = super().list(request, *args, **kwargs)
        cache.set(cache_key, resp.data, timeout=300)
        return resp

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)
        bump_cache_version("opportunities")


class OpportunityDetailView(generics.RetrieveAPIView):
    serializer_class = OpportunitySerializer
    queryset = Opportunity.objects.filter(is_active=True).select_related("creator__profile")


class OpportunityBookmarkToggleView(APIView):
    def post(self, request, pk):
        opp = Opportunity.objects.get(pk=pk, is_active=True)
        bm, created = OpportunityBookmark.objects.get_or_create(user=request.user, opportunity=opp)
        if not created:
            bm.delete()
        bump_cache_version("opportunities")
        return Response({"saved": created})


class OpportunityApplyView(APIView):
    """Idempotent apply endpoint — duplicate calls return existing application safely."""

    def post(self, request, pk):
        opp = Opportunity.objects.get(pk=pk, is_active=True)
        app_obj, created = Application.objects.get_or_create(
            applicant=request.user, opportunity=opp,
            defaults={"note": (request.data.get("note") or "")[:1000]},
        )
        if created:
            bump_cache_version("opportunities")
        return Response(
            ApplicationSerializer(app_obj).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )
