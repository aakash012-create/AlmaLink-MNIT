from django.core.cache import cache
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.moderation.models import AuditLog
from common.caching import bump_cache_version, make_query_cache_key
from common.permissions import IsSuperAdmin
from .models import AdCampaign
from .serializers import AdCampaignAdminSerializer, AdCampaignPublicSerializer


def _active_campaigns_qs(placement: str | None = None):
    now = timezone.now()
    qs = AdCampaign.objects.filter(is_active=True).filter(
        Q(starts_at__isnull=True) | Q(starts_at__lte=now),
        Q(ends_at__isnull=True) | Q(ends_at__gte=now),
    )
    if placement and placement != AdCampaign.Placement.ALL:
        qs = qs.filter(Q(placement=placement) | Q(placement=AdCampaign.Placement.ALL))
    return qs.order_by("-priority", "-created_at")


class ActiveAdsListView(generics.ListAPIView):
    """Return active sponsored ads for a given placement (no pagination needed for ad slots)."""

    serializer_class = AdCampaignPublicSerializer
    pagination_class = None

    def get_queryset(self):
        placement = (self.request.query_params.get("placement") or "").strip()
        return _active_campaigns_qs(placement)[:10]

    def list(self, request, *args, **kwargs):
        cache_key = make_query_cache_key("ads", request, per_user=False)
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)
        resp = super().list(request, *args, **kwargs)
        cache.set(cache_key, resp.data, timeout=300)
        return resp


class AdImpressionView(APIView):
    def post(self, request, pk):
        updated = AdCampaign.objects.filter(pk=pk, is_active=True).update(impressions=F("impressions") + 1)
        if not updated:
            return Response({"detail": "Ad not found or inactive."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"ok": True})


class AdClickView(APIView):
    def post(self, request, pk):
        ad = get_object_or_404(AdCampaign, pk=pk, is_active=True)
        AdCampaign.objects.filter(pk=pk).update(clicks=F("clicks") + 1)
        return Response({"ok": True, "target_url": ad.target_url})


class AdminAdsListCreateView(generics.ListCreateAPIView):
    """Owner-only Ads Manager list & create endpoint."""

    permission_classes = [IsSuperAdmin]
    serializer_class = AdCampaignAdminSerializer
    queryset = AdCampaign.objects.all().order_by("-priority", "-created_at")

    def perform_create(self, serializer):
        ad = serializer.save(created_by=self.request.user)
        bump_cache_version("ads")
        AuditLog.objects.create(
            actor=self.request.user,
            action="ad_campaign_created",
            target_type="AdCampaign",
            target_id=str(ad.id),
            reason=f"{ad.sponsor_name}: {ad.title} ({ad.placement})",
        )


class AdminAdsDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Owner-only Ads Manager update, pause/resume, and delete endpoint."""

    permission_classes = [IsSuperAdmin]
    serializer_class = AdCampaignAdminSerializer
    queryset = AdCampaign.objects.all()

    def perform_update(self, serializer):
        ad = serializer.save()
        bump_cache_version("ads")
        AuditLog.objects.create(
            actor=self.request.user,
            action="ad_campaign_updated",
            target_type="AdCampaign",
            target_id=str(ad.id),
            reason=f"{ad.sponsor_name} active={ad.is_active}",
        )

    def perform_destroy(self, instance):
        bump_cache_version("ads")
        AuditLog.objects.create(
            actor=self.request.user,
            action="ad_campaign_deleted",
            target_type="AdCampaign",
            target_id=str(instance.id),
            reason=f"{instance.sponsor_name}: {instance.title}",
        )
        instance.delete()
