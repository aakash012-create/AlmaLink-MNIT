from rest_framework import generics, serializers
from common.permissions import IsOwnerOrReadOnly
from .models import LostFoundItem


class LostFoundItemSerializer(serializers.ModelSerializer):
    reporter_name = serializers.CharField(source="reporter.profile.display_name", read_only=True, default="")

    class Meta:
        model = LostFoundItem
        fields = ("id", "reporter", "reporter_name", "item_type", "title", "location_description", "description", "status", "created_at")
        read_only_fields = ("id", "reporter", "reporter_name", "created_at")


class LostFoundListCreateView(generics.ListCreateAPIView):
    serializer_class = LostFoundItemSerializer
    queryset = LostFoundItem.objects.select_related("reporter__profile")

    def perform_create(self, serializer):
        serializer.save(reporter=self.request.user)


class LostFoundDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LostFoundItemSerializer
    permission_classes = [IsOwnerOrReadOnly]
    queryset = LostFoundItem.objects.select_related("reporter__profile")
