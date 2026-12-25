from rest_framework import generics, serializers
from common.permissions import IsOwnerOrReadOnly
from .models import Listing


class ListingSerializer(serializers.ModelSerializer):
    seller_name = serializers.CharField(source="seller.profile.display_name", read_only=True, default="")

    class Meta:
        model = Listing
        fields = ("id", "seller", "seller_name", "title", "category", "price_inr", "condition", "description", "status", "created_at")
        read_only_fields = ("id", "seller", "seller_name", "created_at")


class ListingListCreateView(generics.ListCreateAPIView):
    serializer_class = ListingSerializer

    def get_queryset(self):
        qs = Listing.objects.select_related("seller__profile")
        cat = self.request.query_params.get("category")
        return qs.filter(category=cat) if cat else qs

    def perform_create(self, serializer):
        serializer.save(seller=self.request.user)


class ListingDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ListingSerializer
    permission_classes = [IsOwnerOrReadOnly]
    queryset = Listing.objects.select_related("seller__profile")
