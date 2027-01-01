import os
from urllib.parse import urlparse

from rest_framework import serializers

from apps.profiles.serializers import resolve_user_avatar_url
from .models import Reel, ReelComment

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov"}
ALLOWED_VIDEO_CONTENT_TYPES = {"video/mp4", "video/webm", "video/quicktime"}
MAX_REEL_BYTES = 25 * 1024 * 1024  # 25 MB


class ReelCommentSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="Member")

    class Meta:
        model = ReelComment
        fields = ("id", "reel", "author_id", "author_name", "body", "created_at")
        read_only_fields = ("id", "reel", "author_id", "author_name", "created_at")


class ReelSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="Member")
    author_department = serializers.CharField(source="author.profile.department", read_only=True, default="")
    author_avatar_url = serializers.SerializerMethodField()
    playback_url = serializers.SerializerMethodField()
    likes_count = serializers.IntegerField(read_only=True)
    comments_count = serializers.IntegerField(read_only=True, default=0)
    is_liked = serializers.SerializerMethodField()
    is_bookmarked = serializers.SerializerMethodField()

    class Meta:
        model = Reel
        fields = (
            "id", "author_id", "author_name", "author_department", "author_avatar_url",
            "caption", "campus_spot", "video_file", "video_url",
            "playback_url", "likes_count", "comments_count",
            "is_liked", "is_bookmarked", "created_at",
        )
        read_only_fields = (
            "id", "author_id", "author_name", "author_department", "author_avatar_url",
            "playback_url", "likes_count", "comments_count",
            "is_liked", "is_bookmarked", "created_at",
        )
        extra_kwargs = {"video_file": {"write_only": True, "required": False}}

    def get_author_avatar_url(self, obj: Reel) -> str:
        return resolve_user_avatar_url(obj.author, request=self.context.get("request"))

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
        prefetched = getattr(obj, "prefetched_likes", None)
        if prefetched is not None:
            return any(lk.user_id == user.id for lk in prefetched)
        return obj.likes.filter(user=user).exists()

    def get_is_bookmarked(self, obj: Reel) -> bool:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        prefetched = getattr(obj, "prefetched_bookmarks", None)
        if prefetched is not None:
            return any(bm.user_id == user.id for bm in prefetched)
        return obj.bookmarks.filter(user=user).exists()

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
