from rest_framework import serializers
from .models import Post, PostMedia


class PostMediaSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostMedia
        fields = ("id", "storage_key", "content_type", "size_bytes")


class PostSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="Member")
    author_department = serializers.CharField(source="author.profile.department", read_only=True, default="")
    author_verification = serializers.CharField(source="author.verification_status", read_only=True)
    likes_count = serializers.IntegerField(source="likes.count", read_only=True)
    comments_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    is_bookmarked = serializers.SerializerMethodField()
    media = PostMediaSerializer(many=True, read_only=True)

    class Meta:
        model = Post
        fields = (
            "id", "author_id", "author_name", "author_department", "author_verification",
            "post_type", "title", "body", "link_url", "tags", "media",
            "likes_count", "comments_count", "is_liked", "is_bookmarked",
            "created_at", "updated_at",
        )
        read_only_fields = ("id", "author_id", "created_at", "updated_at")

    def get_comments_count(self, obj: Post) -> int:
        return obj.comments.filter(is_deleted=False).count()

    def get_is_liked(self, obj: Post) -> bool:
        req = self.context.get("request")
        if not req or not req.user.is_authenticated:
            return False
        return obj.likes.filter(user=req.user).exists()

    def get_is_bookmarked(self, obj: Post) -> bool:
        req = self.context.get("request")
        if not req or not req.user.is_authenticated:
            return False
        return obj.bookmarks.filter(user=req.user).exists()
