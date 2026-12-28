import hashlib
import json
import mimetypes
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import uuid

from django.conf import settings
from django.db.models import Count
from django.http import FileResponse, Http404, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status
from rest_framework.exceptions import APIException
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from common.permissions import IsOwnerOrReadOnly
from .models import Reel, ReelLike
from .serializers import ReelSerializer

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")


def _cloudinary_configured() -> bool:
    return bool(
        getattr(settings, "CLOUDINARY_CLOUD_NAME", "")
        and getattr(settings, "CLOUDINARY_API_KEY", "")
        and getattr(settings, "CLOUDINARY_API_SECRET", "")
    )


def _upload_video_to_cloudinary(upload, folder: str = "almalink_mnit/reels") -> str:
    """Signed HTTPS multipart upload to Cloudinary (zero extra Python dependencies)."""
    cloud = settings.CLOUDINARY_CLOUD_NAME
    api_key = settings.CLOUDINARY_API_KEY
    api_secret = settings.CLOUDINARY_API_SECRET
    timestamp = str(int(time.time()))
    sig_payload = f"folder={folder}&timestamp={timestamp}{api_secret}"
    signature = hashlib.sha1(sig_payload.encode("utf-8")).hexdigest()

    boundary = "----AlmaLinkBoundary" + uuid.uuid4().hex
    parts: list[bytes] = []

    def add_field(name: str, value: str) -> None:
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode("utf-8")
        )

    add_field("api_key", api_key)
    add_field("timestamp", timestamp)
    add_field("folder", folder)
    add_field("signature", signature)

    filename = os.path.basename(upload.name or "reel.mp4").replace('"', "")
    ctype = getattr(upload, "content_type", "") or "video/mp4"
    upload.seek(0)
    file_bytes = upload.read()
    parts.append(
        (
            f"--{boundary}\r\n"
            f"Content-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n"
        ).encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    req = Request(
        f"https://api.cloudinary.com/v1_1/{cloud}/video/upload",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")[:240]
        raise APIException(f"Cloudinary upload failed ({exc.code}): {err_body}") from exc
    except (URLError, TimeoutError, ValueError) as exc:
        raise APIException(f"Cloudinary upload failed: {exc}") from exc

    secure_url = data.get("secure_url")
    if not secure_url:
        raise APIException("Cloudinary did not return a secure_url for the uploaded video.")
    return secure_url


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
        return (
            Reel.objects.select_related("author__profile")
            .annotate(likes_count=Count("likes"))
            .order_by("-created_at")
        )

    def perform_create(self, serializer):
        upload = serializer.validated_data.get("video_file")
        ctype = getattr(upload, "content_type", "video/mp4") if upload else "video/mp4"
        if upload and _cloudinary_configured():
            secure_url = _upload_video_to_cloudinary(upload)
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
        return Reel.objects.select_related("author__profile").annotate(likes_count=Count("likes"))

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
                    return resp

        resp = FileResponse(open(path, "rb"), content_type=content_type)
        resp["Content-Length"] = str(file_size)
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
