from django.db.models import Q
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.notifications.models import Notification
from .models import Block, Connection, Follow
from .serializers import BlockSerializer, ConnectionSerializer


class ConnectionListCreateView(generics.ListCreateAPIView):
    serializer_class = ConnectionSerializer

    def get_queryset(self):
        me = self.request.user
        return Connection.objects.filter(Q(sender=me) | Q(receiver=me)).select_related(
            "sender__profile", "receiver__profile"
        ).order_by("-created_at")

    def create(self, request, *args, **kwargs):
        receiver_id = request.data.get("receiver")
        if not receiver_id or str(receiver_id) == str(request.user.id):
            return Response({"detail": "Valid target user required."}, status=status.HTTP_400_BAD_REQUEST)
        receiver = User.objects.filter(id=receiver_id, is_active=True).first()
        if not receiver:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        if Block.objects.filter(Q(blocker=request.user, blocked=receiver) | Q(blocker=receiver, blocked=request.user)).exists():
            return Response({"detail": "Cannot connect with this user."}, status=status.HTTP_403_FORBIDDEN)
        existing = Connection.objects.filter(
            Q(sender=request.user, receiver=receiver) | Q(sender=receiver, receiver=request.user),
            status__in=[Connection.Status.PENDING, Connection.Status.ACCEPTED],
        ).first()
        if existing:
            return Response({"detail": "Connection or pending request already exists."}, status=status.HTTP_409_CONFLICT)
        conn, _ = Connection.objects.update_or_create(
            sender=request.user,
            receiver=receiver,
            defaults={"status": Connection.Status.PENDING, "message": (request.data.get("message") or "")[:240]},
        )
        Notification.objects.create(
            recipient=receiver, event_type="connection_request",
            title="New connection request", body=f"{request.user.profile.display_name} wants to connect."
        )
        return Response(ConnectionSerializer(conn).data, status=status.HTTP_201_CREATED)


class ConnectionRespondView(APIView):
    def post(self, request, pk):
        action = request.data.get("action")
        conn = Connection.objects.filter(pk=pk).first()
        if not conn:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        if action == "withdraw" and conn.sender == request.user:
            conn.status = Connection.Status.WITHDRAWN
        elif action in ("accept", "decline") and conn.receiver == request.user:
            conn.status = Connection.Status.ACCEPTED if action == "accept" else Connection.Status.DECLINED
        else:
            return Response({"detail": "Not authorized for this connection action."}, status=status.HTTP_403_FORBIDDEN)
        conn.save(update_fields=["status", "updated_at"])
        return Response(ConnectionSerializer(conn).data)


class FollowToggleView(APIView):
    def post(self, request, user_id):
        target = User.objects.filter(pk=user_id, is_active=True).first()
        if not target or target == request.user:
            return Response({"detail": "Invalid user."}, status=status.HTTP_400_BAD_REQUEST)
        edge, created = Follow.objects.get_or_create(follower=request.user, target=target)
        if not created:
            edge.delete()
        return Response({"following": created})


class BlockListCreateView(generics.ListCreateAPIView):
    serializer_class = BlockSerializer

    def get_queryset(self):
        return Block.objects.filter(blocker=self.request.user).select_related("blocked__profile")

    def create(self, request, *args, **kwargs):
        blocked_id = request.data.get("blocked")
        target = User.objects.filter(pk=blocked_id).first()
        if not target or target == request.user:
            return Response({"detail": "Invalid user."}, status=status.HTTP_400_BAD_REQUEST)
        obj, _ = Block.objects.get_or_create(blocker=request.user, blocked=target)
        return Response(BlockSerializer(obj).data, status=status.HTTP_201_CREATED)


class UnblockView(APIView):
    def delete(self, request, user_id):
        Block.objects.filter(blocker=request.user, blocked_id=user_id).delete()
        return Response({"detail": "Unblocked."})
