import os

from django.db.models import Count
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from common.permissions import IsOwnerOrReadOnly
from .models import Reel, ReelLike
from .serializers import ReelSerializer


class ReelListCreateView(generics.ListCreateAPIView):
    serializer_class = ReelSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        return (
            Reel.objects.select_related("author__profile")
            .annotate(likes_count=Count("likes"))
            .order_by("-created_at")
        )

    def perform_create(self, serializer):
        upload = serializer.validated_data.get("video_file")
        ctype = getattr(upload, "content_type", "video/mp4") if upload else "video/mp4"
        serializer.save(author=self.request.user, content_type=ctype or "video/mp4")


class ReelDetailView(generics.RetrieveDestroyAPIView):
    serializer_class = ReelSerializer
    permission_classes = [permissions.IsAuthenticated, IsOwnerOrReadOnly]

    def get_queryset(self):
        return Reel.objects.select_related("author__profile").annotate(likes_count=Count("likes"))

    def perform_destroy(self, instance):
        if instance.video_file:
            try:
                instance.video_file.delete(save=False)
            except Exception:
                pass
        instance.delete()


class ReelStreamView(APIView):
    """Stream an uploaded reel video file (open for <video> tag playback)."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        reel = get_object_or_404(Reel, pk=pk)
        if not reel.video_file or not os.path.exists(reel.video_file.path):
            raise Http404("Video file not available.")
        resp = FileResponse(
            open(reel.video_file.path, "rb"),
            content_type=reel.content_type or "video/mp4",
        )
        resp["Accept-Ranges"] = "bytes"
        return resp


class ReelLikeToggleView(APIView):
    def post(self, request, pk):
        reel = get_object_or_404(Reel, pk=pk)
        like, created = ReelLike.objects.get_or_create(reel=reel, user=request.user)
        if not created:
            like.delete()
            liked = False
        else:
            liked = True
        return Response({"liked": liked, "likes_count": reel.likes.count()}, status=status.HTTP_200_OK)
