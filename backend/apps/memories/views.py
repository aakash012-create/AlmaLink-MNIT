from rest_framework import generics, serializers
from .models import BatchMemory


class BatchMemorySerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.profile.display_name", read_only=True, default="")

    class Meta:
        model = BatchMemory
        fields = ("id", "author", "author_name", "batch_year", "campus_spot", "title", "story", "visibility", "created_at")
        read_only_fields = ("id", "author", "author_name", "created_at")


class BatchMemoryListCreateView(generics.ListCreateAPIView):
    serializer_class = BatchMemorySerializer
    queryset = BatchMemory.objects.select_related("author__profile")

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)
