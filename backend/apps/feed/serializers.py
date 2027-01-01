from rest_framework import serializers
from apps.profiles.serializers import resolve_user_avatar_url
from .models import Post, PostMedia


class PostMediaSerializer(serializers.ModelSerializer):
    playback_url = serializers.SerializerMethodField()

    class Meta:
        model = PostMedia
        fields = ("id", "storage_key", "media_url", "playback_url", "media_type", "content_type", "size_bytes")

    def get_playback_url(self, obj: PostMedia) -> str:
        if obj.media_url:
            return obj.media_url
        if obj.file:
            rel = f"/api/v1/posts/media/{obj.id}/"
            req = self.context.get("request")
            return req.build_absolute_uri(rel) if req else rel
        if obj.storage_key and (
            obj.storage_key.startswith("https://") or obj.storage_key.startswith("http://")
        ):
            return obj.storage_key
        return ""


class PostSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="Member")
    author_department = serializers.CharField(source="author.profile.department", read_only=True, default="")
    author_avatar_url = serializers.SerializerMethodField()
    author_verification = serializers.CharField(source="author.verification_status", read_only=True)
    likes_count = serializers.SerializerMethodField()
    comments_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    is_bookmarked = serializers.SerializerMethodField()
    media = PostMediaSerializer(many=True, read_only=True)

    class Meta:
        model = Post
        fields = (
            "id", "author_id", "author_name", "author_department", "author_avatar_url", "author_verification",
            "post_type", "title", "body", "link_url", "tags", "media",
            "likes_count", "comments_count", "is_liked", "is_bookmarked",
            "created_at", "updated_at",
        )
        read_only_fields = ("id", "author_id", "author_avatar_url", "created_at", "updated_at")
        extra_kwargs = {
            "body": {"required": False, "allow_blank": True},
        }

    def get_author_avatar_url(self, obj: Post) -> str:
        return resolve_user_avatar_url(obj.author, request=self.context.get("request"))

    def get_likes_count(self, obj: Post) -> int:
        # Uses prefetched `likes` from PostListCreateView instead of issuing 1 SQL COUNT per post.
        return len(obj.likes.all())

    def get_comments_count(self, obj: Post) -> int:
        # Uses prefetched `comments` from PostListCreateView instead of issuing 1 SQL COUNT per post.
        return sum(1 for c in obj.comments.all() if not c.is_deleted)

    def get_is_liked(self, obj: Post) -> bool:
        req = self.context.get("request")
        if not req or not req.user.is_authenticated:
            return False
        uid = req.user.id
        return any(lk.user_id == uid for lk in obj.likes.all())

    def get_is_bookmarked(self, obj: Post) -> bool:
        req = self.context.get("request")
        if not req or not req.user.is_authenticated:
            return False
        uid = req.user.id
        return any(bm.user_id == uid for bm in obj.bookmarks.all())
