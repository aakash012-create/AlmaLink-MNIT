import os
from urllib.parse import urlparse

from rest_framework import serializers

from .models import Reel

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov"}
ALLOWED_VIDEO_CONTENT_TYPES = {"video/mp4", "video/webm", "video/quicktime"}
MAX_REEL_BYTES = 25 * 1024 * 1024  # 25 MB


class ReelSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="Member")
    author_department = serializers.CharField(source="author.profile.department", read_only=True, default="")
    playback_url = serializers.SerializerMethodField()
    likes_count = serializers.IntegerField(read_only=True)
    is_liked = serializers.SerializerMethodField()

    class Meta:
        model = Reel
        fields = (
            "id", "author_id", "author_name", "author_department",
            "caption", "campus_spot", "video_file", "video_url",
            "playback_url", "likes_count", "is_liked", "created_at",
        )
        read_only_fields = ("id", "author_id", "author_name", "author_department", "playback_url", "likes_count", "is_liked", "created_at")
        extra_kwargs = {"video_file": {"write_only": True, "required": False}}

    def get_playback_url(self, obj: Reel) -> str:
        if obj.video_file:
            request = self.context.get("request")
            path = f"/api/v1/reels/{obj.id}/stream/"
            return request.build_absolute_uri(path) if request else path
        return obj.video_url or ""

    def get_is_liked(self, obj: Reel) -> bool:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        return obj.likes.filter(user=user).exists()

    def validate_video_url(self, value: str) -> str:
        if not value:
            return value
        parsed = urlparse(value.strip())
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise serializers.ValidationError("video_url must be a valid http:// or https:// URL.")
        return value.strip()

    def validate_video_file(self, upload):
        if not upload:
            return upload
        if upload.size > MAX_REEL_BYTES:
            raise serializers.ValidationError("Video file must be 25 MB or smaller.")
        ext = os.path.splitext(upload.name or "")[1].lower()
        if ext not in ALLOWED_VIDEO_EXTENSIONS:
            raise serializers.ValidationError("Only .mp4, .webm, or .mov videos are supported.")
        ctype = (getattr(upload, "content_type", "") or "").lower()
        if ctype and ctype not in ALLOWED_VIDEO_CONTENT_TYPES and ctype != "application/octet-stream":
            raise serializers.ValidationError("Unsupported video MIME type.")
        return upload

    def validate(self, attrs):
        if not attrs.get("video_file") and not attrs.get("video_url"):
            raise serializers.ValidationError("Upload a video file (.mp4/.webm/.mov) or provide a direct video URL.")
        return attrs
