from django.core.cache import cache
from rest_framework import generics, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView
from common.caching import bump_cache_version, make_query_cache_key
from .models import Event, EventRegistration


class EventSerializer(serializers.ModelSerializer):
    organizer_name = serializers.CharField(source="organizer.profile.display_name", read_only=True, default="")
    registrations_count = serializers.SerializerMethodField()
    is_registered = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = ("id", "organizer", "organizer_name", "title", "description", "venue", "starts_at", "ends_at", "capacity", "registrations_count", "is_registered", "created_at")
        read_only_fields = ("id", "organizer", "organizer_name", "created_at")

    def get_registrations_count(self, obj: Event) -> int:
        return len(obj.registrations.all())

    def get_is_registered(self, obj: Event) -> bool:
        req = self.context.get("request")
        if not req or not req.user.is_authenticated:
            return False
        uid = req.user.id
        return any(r.user_id == uid for r in obj.registrations.all())


class EventListCreateView(generics.ListCreateAPIView):
    serializer_class = EventSerializer
    queryset = Event.objects.select_related("organizer__profile").prefetch_related("registrations")

    def list(self, request, *args, **kwargs):
        cache_key = make_query_cache_key("events", request, per_user=True)
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)
        resp = super().list(request, *args, **kwargs)
        cache.set(cache_key, resp.data, timeout=300)
        return resp

    def perform_create(self, serializer):
        serializer.save(organizer=self.request.user)
        bump_cache_version("events")


class EventRegisterView(APIView):
    def post(self, request, pk):
        ev = Event.objects.get(pk=pk)
        _, created = EventRegistration.objects.get_or_create(event=ev, user=request.user)
        if created:
            bump_cache_version("events")
        return Response({"registered": True, "created": created, "registrations_count": ev.registrations.count()}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
