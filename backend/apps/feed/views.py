import json
import mimetypes
import os
import re
from urllib.parse import urlparse

from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.connections.models import Block
from common.permissions import IsOwnerOrReadOnly
from common.storage import upload_media_with_overflow
from .models import Bookmark, Like, Post, PostMedia
from .serializers import PostSerializer

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
VIDEO_EXTS = {".mp4", ".webm", ".mov"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_VIDEO_BYTES = 25 * 1024 * 1024  # 25 MB


def _parse_tags(raw_tags) -> list[str]:
    if raw_tags is None:
        return []
    if isinstance(raw_tags, list):
        return [str(t).strip().lstrip("#")[:40] for t in raw_tags if str(t).strip()][:12]
    if isinstance(raw_tags, str):
        text = raw_tags.strip()
        if not text:
            return []
        if text.startswith("["):
            try:
                parsed = json.loads(text)
                if isinstance(parsed, list):
                    return [str(t).strip().lstrip("#")[:40] for t in parsed if str(t).strip()][:12]
            except ValueError:
                pass
        return [t.strip().lstrip("#")[:40] for t in text.split(",") if t.strip()][:12]
    return []


def _classify_upload(upload) -> tuple[str, str]:
    ext = os.path.splitext(upload.name or "")[1].lower()
    ctype = (getattr(upload, "content_type", "") or "").lower()
    if ext in VIDEO_EXTS or ctype.startswith("video/"):
        if upload.size > MAX_VIDEO_BYTES:
            raise ValidationError("Video size must be 25 MB or less.")
        return "video", ctype or mimetypes.guess_type(upload.name or "")[0] or "video/mp4"
    if ext in IMAGE_EXTS or ctype.startswith("image/"):
        if upload.size > MAX_IMAGE_BYTES:
            raise ValidationError("Image size must be 10 MB or less.")
        return "image", ctype or mimetypes.guess_type(upload.name or "")[0] or "image/jpeg"
    raise ValidationError("Only photos (.jpg, .png, .webp, .gif) and videos (.mp4, .webm, .mov) are allowed.")


def _classify_url(url: str) -> tuple[str, str]:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValidationError("Media URL must start with https:// or http://.")
    ext = os.path.splitext(parsed.path)[1].lower()
    if ext in VIDEO_EXTS:
        return "video", mimetypes.guess_type(parsed.path)[0] or "video/mp4"
    return "image", mimetypes.guess_type(parsed.path)[0] or "image/jpeg"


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


class PostListCreateView(generics.ListCreateAPIView):
    serializer_class = PostSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        me = self.request.user
        blocked = set(Block.objects.filter(blocker=me).values_list("blocked_id", flat=True)) | set(
            Block.objects.filter(blocked=me).values_list("blocker_id", flat=True)
        )
        qs = (
            Post.objects.select_related("author", "author__profile")
            .prefetch_related("media", "likes", "bookmarks", "comments")
            .filter(is_deleted=False, author__is_active=True)
            .exclude(author_id__in=blocked)
        )
        post_type = self.request.query_params.get("post_type")
        q = self.request.query_params.get("q", "").strip()
        tag = self.request.query_params.get("tag", "").strip().lstrip("#")
        bookmarked = self.request.query_params.get("bookmarked")
        if post_type:
            qs = qs.filter(post_type=post_type)
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(body__icontains=q))
        if tag:
            tag_lower = tag.lower()
            matched_ids = [
                pid for pid, tags in qs.select_related(None).prefetch_related(None).values_list("id", "tags")
                if any(str(t).strip().lstrip("#").lower() == tag_lower for t in (tags or []))
            ]
            qs = qs.filter(id__in=matched_ids)
        if bookmarked == "true":
            qs = qs.filter(bookmarks__user=me)
        return qs

    def create(self, request, *args, **kwargs):
        media_file = request.FILES.get("media_file")
        media_url = (request.data.get("media_url") or "").strip()
        body_text = (request.data.get("body") or "").strip()

        if not body_text and not media_file and not media_url:
            return Response(
                {"detail": "Add a caption, photo, or video to publish a post."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = {
            "post_type": request.data.get("post_type") or Post.PostType.UPDATE,
            "title": (request.data.get("title") or "").strip(),
            "body": body_text,
            "link_url": (request.data.get("link_url") or "").strip(),
            "tags": _parse_tags(request.data.get("tags")),
        }

        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)

        media_type = ""
        media_ctype = ""
        if media_file:
            media_type, media_ctype = _classify_upload(media_file)
        elif media_url:
            media_type, media_ctype = _classify_url(media_url)

        with transaction.atomic():
            post = serializer.save(author=request.user)
            if media_file:
                secure_url = upload_media_with_overflow(
                    media_file, folder="almalink_mnit/posts", resource_type="auto"
                )
                if secure_url:
                    PostMedia.objects.create(
                        post=post,
                        media_url=secure_url,
                        media_type=media_type,
                        content_type=media_ctype,
                        size_bytes=media_file.size or 0,
                    )
                else:
                    PostMedia.objects.create(
                        post=post,
                        file=media_file,
                        storage_key=os.path.basename(media_file.name or "")[:255],
                        media_type=media_type,
                        content_type=media_ctype,
                        size_bytes=media_file.size or 0,
                    )
            elif media_url:
                PostMedia.objects.create(
                    post=post,
                    media_url=media_url,
                    media_type=media_type,
                    content_type=media_ctype,
                    size_bytes=0,
                )

        out = self.get_serializer(post)
        headers = self.get_success_headers(out.data)
        return Response(out.data, status=status.HTTP_201_CREATED, headers=headers)


class PostMediaStreamView(APIView):
    """Serve an uploaded post photo/video with HTTP Range (206) support for video seeking."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, media_id):
        media = get_object_or_404(PostMedia, pk=media_id, post__is_deleted=False)
        if not media.file:
            raise Http404("Media file not available.")
        try:
            path = media.file.path
        except ValueError as exc:
            raise Http404("Media file path unavailable.") from exc
        if not os.path.exists(path):
            raise Http404("Media file not available on disk.")

        file_size = os.path.getsize(path)
        guessed, _ = mimetypes.guess_type(path)
        content_type = media.content_type or guessed or "application/octet-stream"
        range_header = request.headers.get("Range") or request.META.get("HTTP_RANGE", "")

        if range_header and media.media_type == "video":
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


class PostDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PostSerializer
    permission_classes = [IsOwnerOrReadOnly]
    queryset = Post.objects.filter(is_deleted=False).select_related("author", "author__profile")

    def perform_destroy(self, instance: Post):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted", "updated_at"])


class PostLikeToggleView(APIView):
    def post(self, request, pk):
        post = get_object_or_404(Post, pk=pk, is_deleted=False)
        like, created = Like.objects.get_or_create(user=request.user, post=post)
        if not created:
            like.delete()
        return Response({"liked": created, "likes_count": post.likes.count()})


class PostBookmarkToggleView(APIView):
    def post(self, request, pk):
        post = get_object_or_404(Post, pk=pk, is_deleted=False)
        bm, created = Bookmark.objects.get_or_create(user=request.user, post=post)
        if not created:
            bm.delete()
        return Response({"bookmarked": created}, status=status.HTTP_200_OK)
