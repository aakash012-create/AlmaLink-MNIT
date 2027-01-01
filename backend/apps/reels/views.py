import mimetypes
import os
import re

from django.db.models import Count, Prefetch
from django.http import FileResponse, Http404, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from common.permissions import IsOwnerOrReadOnly
from common.storage import upload_media_with_overflow
from .models import Reel, ReelBookmark, ReelComment, ReelLike
from .serializers import ReelCommentSerializer, ReelSerializer

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")


def _file_slice_iterator(path: str, start: int, length: int, chunk_size: int = 8192 * 8):
    with open(path, "rb") as fh:
        fh.seek(start)
        remaining = length
        while remaining > 0:
            data = fh.read(min(chunk_size, remaining))
            if not data:
                break
            remaining -= len(data)
            yield data


class ReelListCreateView(generics.ListCreateAPIView):
    serializer_class = ReelSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        qs = (
            Reel.objects.select_related("author__profile")
            .prefetch_related(
                Prefetch("likes", to_attr="prefetched_likes"),
                Prefetch("bookmarks", to_attr="prefetched_bookmarks"),
            )
            .annotate(likes_count=Count("likes", distinct=True), comments_count=Count("comments", distinct=True))
            .order_by("-created_at")
        )
        if self.request.query_params.get("saved") == "true":
            qs = qs.filter(bookmarks__user=self.request.user)
        return qs

    def perform_create(self, serializer):
        upload = serializer.validated_data.get("video_file")
        ctype = getattr(upload, "content_type", "video/mp4") if upload else "video/mp4"
        if upload:
            secure_url = upload_media_with_overflow(upload, folder="almalink_mnit/reels", resource_type="video")
            if secure_url:
                serializer.save(
                    author=self.request.user,
                    video_file="",
                    video_url=secure_url,
                    content_type=ctype or "video/mp4",
                )
                return
        serializer.save(author=self.request.user, content_type=ctype or "video/mp4")


class ReelDetailView(generics.RetrieveDestroyAPIView):
    serializer_class = ReelSerializer
    permission_classes = [permissions.IsAuthenticated, IsOwnerOrReadOnly]

    def get_queryset(self):
        return (
            Reel.objects.select_related("author__profile")
            .prefetch_related(
                Prefetch("likes", to_attr="prefetched_likes"),
                Prefetch("bookmarks", to_attr="prefetched_bookmarks"),
            )
            .annotate(likes_count=Count("likes", distinct=True), comments_count=Count("comments", distinct=True))
        )

    def perform_destroy(self, instance):
        if instance.video_file:
            try:
                instance.video_file.delete(save=False)
            except Exception:
                pass
        instance.delete()


class ReelStreamView(APIView):
    """Stream an uploaded reel video with HTTP Range (206) support for smooth scrubbing/looping."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        reel = get_object_or_404(Reel, pk=pk)
        if not reel.video_file:
            raise Http404("Video file not available.")
        try:
            path = reel.video_file.path
        except ValueError as exc:
            raise Http404("Video file path unavailable.") from exc
        if not os.path.exists(path):
            raise Http404("Video file not available on disk.")

        file_size = os.path.getsize(path)
        guessed, _ = mimetypes.guess_type(path)
        content_type = reel.content_type or guessed or "video/mp4"
        range_header = request.headers.get("Range") or request.META.get("HTTP_RANGE", "")

        if range_header:
            match = RANGE_RE.match(range_header.strip())
            if match:
                first_str, last_str = match.groups()
                start = int(first_str) if first_str else 0
                end = int(last_str) if last_str else file_size - 1
                end = min(end, file_size - 1)
                if start <= end < file_size:
                    length = end - start + 1
                    resp = StreamingHttpResponse(
                        _file_slice_iterator(path, start, length),
                        status=206,
                        content_type=content_type,
                    )
                    resp["Content-Range"] = f"bytes {start}-{end}/{file_size}"
                    resp["Content-Length"] = str(length)
                    resp["Accept-Ranges"] = "bytes"
                    resp["Cache-Control"] = "public, max-age=86400"
                    return resp

        resp = FileResponse(open(path, "rb"), content_type=content_type)
        resp["Content-Length"] = str(file_size)
        resp["Accept-Ranges"] = "bytes"
        resp["Cache-Control"] = "public, max-age=86400"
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


class ReelBookmarkToggleView(APIView):
    def post(self, request, pk):
        reel = get_object_or_404(Reel, pk=pk)
        bm, created = ReelBookmark.objects.get_or_create(reel=reel, user=request.user)
        if not created:
            bm.delete()
        return Response({"bookmarked": created}, status=status.HTTP_200_OK)


class ReelCommentListCreateView(generics.ListCreateAPIView):
    serializer_class = ReelCommentSerializer
    pagination_class = None

    def get_queryset(self):
        return ReelComment.objects.select_related("author__profile").filter(reel_id=self.kwargs["pk"])

    def perform_create(self, serializer):
        reel = get_object_or_404(Reel, pk=self.kwargs["pk"])
        serializer.save(reel=reel, author=self.request.user)


class ReelCommentDeleteView(APIView):
    def delete(self, request, pk):
        comment = get_object_or_404(ReelComment.objects.select_related("reel"), pk=pk)
        if comment.author_id != request.user.id and comment.reel.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own comments or comments on your reel.")
        comment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
