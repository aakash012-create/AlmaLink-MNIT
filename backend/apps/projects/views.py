from rest_framework import generics, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import ProjectApplication, ProjectPost


class ProjectPostSerializer(serializers.ModelSerializer):
    owner_name = serializers.CharField(source="owner.profile.display_name", read_only=True, default="")

    class Meta:
        model = ProjectPost
        fields = ("id", "owner", "owner_name", "title", "summary", "required_skills", "status", "created_at")
        read_only_fields = ("id", "owner", "owner_name", "created_at")


class ProjectListCreateView(generics.ListCreateAPIView):
    serializer_class = ProjectPostSerializer
    queryset = ProjectPost.objects.select_related("owner__profile")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class ProjectApplyView(APIView):
    def post(self, request, pk):
        proj = ProjectPost.objects.get(pk=pk)
        _, created = ProjectApplication.objects.get_or_create(
            project=proj, applicant=request.user, defaults={"pitch": (request.data.get("pitch") or "")[:600]}
        )
        return Response({"applied": True, "created": created}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
