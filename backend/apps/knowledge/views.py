from django.db.models import F
from rest_framework import generics, serializers
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import KnowledgePost


class KnowledgePostSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="")

    class Meta:
        model = KnowledgePost
        fields = ("id", "author", "author_name", "kind", "subject", "title", "body", "resource_url", "upvotes", "created_at")
        read_only_fields = ("id", "author", "author_name", "upvotes", "created_at")


class KnowledgeListCreateView(generics.ListCreateAPIView):
    serializer_class = KnowledgePostSerializer

    def get_queryset(self):
        qs = KnowledgePost.objects.select_related("author__profile")
        kind = self.request.query_params.get("kind")
        return qs.filter(kind=kind) if kind else qs

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)


class KnowledgeUpvoteView(APIView):
    def post(self, request, pk):
        KnowledgePost.objects.filter(pk=pk).update(upvotes=F("upvotes") + 1)
        obj = KnowledgePost.objects.get(pk=pk)
        return Response({"upvotes": obj.upvotes})
