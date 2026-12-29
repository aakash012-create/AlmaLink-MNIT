from django.utils import timezone
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import DeviceToken, Notification
from .serializers import DeviceTokenSerializer, NotificationSerializer


class NotificationListView(generics.ListAPIView):
    serializer_class = NotificationSerializer

    def get_queryset(self):
        return Notification.objects.filter(recipient=self.request.user)


class NotificationReadView(APIView):
    def post(self, request, pk):
        notif = Notification.objects.filter(pk=pk, recipient=request.user).first()
        if not notif:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        notif.read_at = timezone.now()
        notif.save(update_fields=["read_at"])
        return Response(NotificationSerializer(notif).data)


class NotificationMarkAllReadView(APIView):
    def post(self, request):
        count = Notification.objects.filter(recipient=request.user, read_at__isnull=True).update(
            read_at=timezone.now()
        )
        return Response({"marked_read": count}, status=status.HTTP_200_OK)


class RegisterDeviceTokenView(APIView):
    def post(self, request):
        token = (request.data.get("token") or "").strip()
        platform = request.data.get("platform", "android")
        if not token:
            return Response({"detail": "token required."}, status=status.HTTP_400_BAD_REQUEST)
        obj, _ = DeviceToken.objects.update_or_create(token=token, defaults={"user": request.user, "platform": platform})
        return Response(DeviceTokenSerializer(obj).data, status=status.HTTP_201_CREATED)
