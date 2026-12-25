from rest_framework import generics, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import Event, EventRegistration


class EventSerializer(serializers.ModelSerializer):
    organizer_name = serializers.CharField(source="organizer.profile.display_name", read_only=True, default="")
    registrations_count = serializers.IntegerField(source="registrations.count", read_only=True)
    is_registered = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = ("id", "organizer", "organizer_name", "title", "description", "venue", "starts_at", "ends_at", "capacity", "registrations_count", "is_registered", "created_at")
        read_only_fields = ("id", "organizer", "organizer_name", "created_at")

    def get_is_registered(self, obj: Event) -> bool:
        req = self.context.get("request")
        return bool(req and req.user.is_authenticated and obj.registrations.filter(user=req.user).exists())


class EventListCreateView(generics.ListCreateAPIView):
    serializer_class = EventSerializer
    queryset = Event.objects.select_related("organizer__profile").prefetch_related("registrations")

    def perform_create(self, serializer):
        serializer.save(organizer=self.request.user)


class EventRegisterView(APIView):
    def post(self, request, pk):
        ev = Event.objects.get(pk=pk)
        _, created = EventRegistration.objects.get_or_create(event=ev, user=request.user)
        return Response({"registered": True, "created": created, "registrations_count": ev.registrations.count()}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
