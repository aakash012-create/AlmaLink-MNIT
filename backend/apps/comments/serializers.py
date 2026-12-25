from rest_framework import serializers
from .models import Comment


class CommentSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(source="author.id", read_only=True)
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="Member")

    class Meta:
        model = Comment
        fields = ("id", "post", "author_id", "author_name", "body", "created_at")
        read_only_fields = ("id", "post", "author_id", "created_at")
