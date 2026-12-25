from django.db import transaction
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.models import User
from common.permissions import IsModeratorOrAdmin
from .models import AuditLog, ModerationAction, Report
from .serializers import AuditLogSerializer, ModerationActionSerializer, ReportSerializer


class ReportCreateView(generics.CreateAPIView):
    serializer_class = ReportSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "report"

    def perform_create(self, serializer):
        report = serializer.save(reporter=self.request.user)
        AuditLog.objects.create(
            actor=self.request.user, action="report_created",
            target_type=report.target_type, target_id=report.target_id, reason=report.reason,
        )


class ReportQueueView(generics.ListAPIView):
    permission_classes = [IsModeratorOrAdmin]
    serializer_class = ReportSerializer

    def get_queryset(self):
        status_param = self.request.query_params.get("status")
        qs = Report.objects.select_related("reporter").order_by("-created_at")
        return qs.filter(status=status_param) if status_param else qs


class ReportActionView(APIView):
    permission_classes = [IsModeratorOrAdmin]

    def post(self, request, pk):
        new_status = request.data.get("status", "resolved")
        action_type = request.data.get("action_type", "review")
        reason = (request.data.get("reason") or "").strip()
        if new_status not in ("resolved", "dismissed", "reviewing"):
            return Response({"detail": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            report = Report.objects.select_for_update().get(pk=pk)
            report.status = new_status
            report.save(update_fields=["status", "updated_at"])
            action = ModerationAction.objects.create(
                report=report, moderator=request.user, action_type=action_type, reason=reason
            )
            if action_type == "suspend_user" and report.target_type == "user":
                User.objects.filter(id=report.target_id).update(account_status=User.AccountStatus.SUSPENDED, is_active=False)
            AuditLog.objects.create(
                actor=request.user, action=f"moderation_{action_type}",
                target_type=report.target_type, target_id=report.target_id, reason=reason,
            )
        return Response({"report": ReportSerializer(report).data, "action": ModerationActionSerializer(action).data})


class AuditLogListView(generics.ListAPIView):
    permission_classes = [IsModeratorOrAdmin]
    serializer_class = AuditLogSerializer
    queryset = AuditLog.objects.select_related("actor").all()[:200]
