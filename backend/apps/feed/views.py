from django.db.models import Q
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.connections.models import Block
from common.permissions import IsOwnerOrReadOnly
from .models import Bookmark, Like, Post
from .serializers import PostSerializer


class PostListCreateView(generics.ListCreateAPIView):
    serializer_class = PostSerializer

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
        bookmarked = self.request.query_params.get("bookmarked")
        if post_type:
            qs = qs.filter(post_type=post_type)
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(body__icontains=q))
        if bookmarked == "true":
            qs = qs.filter(bookmarks__user=me)
        return qs

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)


class PostDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PostSerializer
    permission_classes = [IsOwnerOrReadOnly]
    queryset = Post.objects.filter(is_deleted=False).select_related("author", "author__profile")

    def perform_destroy(self, instance: Post):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted", "updated_at"])


class PostLikeToggleView(APIView):
    def post(self, request, pk):
        post = Post.objects.get(pk=pk, is_deleted=False)
        like, created = Like.objects.get_or_create(user=request.user, post=post)
        if not created:
            like.delete()
        return Response({"liked": created, "likes_count": post.likes.count()})


class PostBookmarkToggleView(APIView):
    def post(self, request, pk):
        post = Post.objects.get(pk=pk, is_deleted=False)
        bm, created = Bookmark.objects.get_or_create(user=request.user, post=post)
        if not created:
            bm.delete()
        return Response({"bookmarked": created}, status=status.HTTP_200_OK)
