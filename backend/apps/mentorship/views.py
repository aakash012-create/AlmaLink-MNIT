from django.db.models import Q
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications.models import Notification
from .models import MentorProfile, MentorshipRequest
from .serializers import MentorProfileSerializer, MentorshipRequestSerializer


class MentorListView(generics.ListAPIView):
    serializer_class = MentorProfileSerializer

    def get_queryset(self):
        qs = MentorProfile.objects.select_related("user", "user__profile").filter(
            is_available=True, user__is_active=True
        )
        topic = self.request.query_params.get("topic", "").strip().lower()
        dept = self.request.query_params.get("department", "").strip()
        if dept:
            qs = qs.filter(user__profile__department__icontains=dept)
        if topic:
            qs = [m for m in qs if any(topic in t.lower() for t in (m.topics or []))]
        return qs


class MentorOptInView(APIView):
    def get(self, request):
        obj, _ = MentorProfile.objects.get_or_create(user=request.user)
        return Response(MentorProfileSerializer(obj).data)

    def patch(self, request):
        obj, _ = MentorProfile.objects.get_or_create(user=request.user)
        serializer = MentorProfileSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class MentorshipRequestListCreateView(generics.ListCreateAPIView):
    serializer_class = MentorshipRequestSerializer

    def get_queryset(self):
        me = self.request.user
        return MentorshipRequest.objects.filter(Q(mentor=me) | Q(mentee=me)).select_related(
            "mentor__profile", "mentee__profile"
        ).order_by("-created_at")

    def perform_create(self, serializer):
        req = serializer.save(mentee=self.request.user)
        Notification.objects.create(
            recipient=req.mentor, event_type="mentorship_request",
            title="New mentorship request", body=f"{self.request.user.profile.display_name}: {req.topic}"
        )


class MentorshipRespondView(APIView):
    def post(self, request, pk):
        mr = MentorshipRequest.objects.filter(pk=pk).first()
        if not mr:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        action = request.data.get("action")
        if action in ("accepted", "declined") and mr.mentor == request.user:
            mr.status = action
        elif action == "completed" and request.user in (mr.mentor, mr.mentee):
            mr.status = "completed"
        else:
            return Response({"detail": "Not authorized."}, status=status.HTTP_403_FORBIDDEN)
        if "feedback_rating" in request.data and request.user == mr.mentee:
            mr.feedback_rating = int(request.data["feedback_rating"])
            mr.feedback_note = (request.data.get("feedback_note") or "")[:500]
        mr.save()
        return Response(MentorshipRequestSerializer(mr).data)
