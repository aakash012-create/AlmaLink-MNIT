from rest_framework import generics
from rest_framework.exceptions import PermissionDenied
from apps.feed.models import Post
from .models import Comment
from .serializers import CommentSerializer


class PostCommentListCreateView(generics.ListCreateAPIView):
    serializer_class = CommentSerializer

    def get_queryset(self):
        return Comment.objects.filter(post_id=self.kwargs["post_id"], is_deleted=False).select_related("author", "author__profile")

    def perform_create(self, serializer):
        post = Post.objects.get(pk=self.kwargs["post_id"], is_deleted=False)
        serializer.save(post=post, author=self.request.user)


class CommentDeleteView(generics.DestroyAPIView):
    serializer_class = CommentSerializer
    queryset = Comment.objects.filter(is_deleted=False).select_related("post")

    def perform_destroy(self, instance: Comment):
        if instance.author_id != self.request.user.id and instance.post.author_id != self.request.user.id:
            raise PermissionDenied("You can only delete your own comments or comments on your post.")
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])
