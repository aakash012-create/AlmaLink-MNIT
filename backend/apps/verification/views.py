from django.db import transaction
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.moderation.models import AuditLog
from common.permissions import IsModeratorOrAdmin
from common.uploads import validate_and_make_storage_key
from .models import VerificationRequest
from .serializers import VerificationRequestSerializer


class SubmitVerificationView(generics.ListCreateAPIView):
    serializer_class = VerificationRequestSerializer

    def get_queryset(self):
        return VerificationRequest.objects.filter(user=self.request.user).order_by("-submitted_at")

    def perform_create(self, serializer):
        evidence_key = ""
        upload = self.request.FILES.get("evidence")
        if upload:
            evidence_key, _, _ = validate_and_make_storage_key(upload, prefix="private_verification")
        req = serializer.save(user=self.request.user, evidence_key=evidence_key)
        self.request.user.verification_status = User.VerificationStatus.PENDING
        self.request.user.save(update_fields=["verification_status", "updated_at"])
        AuditLog.objects.create(
            actor=self.request.user, action="verification_submitted",
            target_type="VerificationRequest", target_id=str(req.id), reason=req.verification_type,
        )


class VerificationQueueView(generics.ListAPIView):
    permission_classes = [IsModeratorOrAdmin]
    serializer_class = VerificationRequestSerializer

    def get_queryset(self):
        status_filter = self.request.query_params.get("status", "pending")
        qs = VerificationRequest.objects.select_related("user").order_by("submitted_at")
        return qs.filter(status=status_filter) if status_filter else qs


class ReviewVerificationView(APIView):
    """Approve or reject a verification request, including persistent student->alumni transition."""

    permission_classes = [IsModeratorOrAdmin]

    def post(self, request, pk):
        decision = request.data.get("decision")
        review_note = (request.data.get("review_note") or "").strip()
        if decision not in ("approved", "rejected"):
            return Response({"detail": "decision must be 'approved' or 'rejected'."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            vr = VerificationRequest.objects.select_for_update().select_related("user").get(pk=pk)
            vr.status = decision
            vr.review_note = review_note
            vr.reviewed_by = request.user
            vr.reviewed_at = timezone.now()
            vr.save()

            target = vr.user
            if decision == "approved":
                if vr.verification_type in (
                    VerificationRequest.VerificationType.ALUMNI,
                    VerificationRequest.VerificationType.STUDENT_TO_ALUMNI,
                ):
                    target.verification_status = User.VerificationStatus.VERIFIED_ALUMNI
                    if target.role in (User.Role.STUDENT, User.Role.POSTGRADUATE):
                        target.role = User.Role.ALUMNI
                    if hasattr(target, "profile"):
                        target.profile.academic_status = "alumni"
                        target.profile.save(update_fields=["academic_status"])
                else:
                    target.verification_status = User.VerificationStatus.VERIFIED_STUDENT
            else:
                target.verification_status = User.VerificationStatus.UNVERIFIED
            target.save(update_fields=["verification_status", "role", "updated_at"])

            AuditLog.objects.create(
                actor=request.user, action=f"verification_{decision}",
                target_type="User", target_id=str(target.id), reason=review_note or vr.verification_type,
            )

        return Response(VerificationRequestSerializer(vr).data)
