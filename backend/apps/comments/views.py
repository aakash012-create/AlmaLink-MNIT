from rest_framework import generics
from apps.feed.models import Post
from common.permissions import IsOwnerOrReadOnly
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
    permission_classes = [IsOwnerOrReadOnly]
    queryset = Comment.objects.filter(is_deleted=False)

    def perform_destroy(self, instance: Comment):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])
