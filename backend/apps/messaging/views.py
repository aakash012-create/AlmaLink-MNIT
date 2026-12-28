from django.db import transaction
from django.db.models import Q
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.connections.models import Block
from .models import Conversation, ConversationMember, Message
from .serializers import ConversationSerializer, MessageSerializer


class ConversationListCreateView(generics.ListCreateAPIView):
    serializer_class = ConversationSerializer

    def get_queryset(self):
        return (
            Conversation.objects.filter(members__user=self.request.user)
            .prefetch_related("members__user__profile", "messages")
            .distinct()
            .order_by("-updated_at")
        )

    def create(self, request, *args, **kwargs):
        if request.data.get("is_group"):
            group_name = (request.data.get("name") or "").strip()[:120]
            raw_ids = request.data.get("member_ids") or []
            if not group_name:
                return Response({"detail": "Group name is required."}, status=status.HTTP_400_BAD_REQUEST)
            if not isinstance(raw_ids, list):
                return Response({"detail": "member_ids must be a list."}, status=status.HTTP_400_BAD_REQUEST)

            blocked_ids = set(
                Block.objects.filter(blocker=request.user).values_list("blocked_id", flat=True)
            ) | set(
                Block.objects.filter(blocked=request.user).values_list("blocker_id", flat=True)
            )
            peers = (
                User.objects.filter(pk__in=raw_ids, is_active=True)
                .exclude(pk=request.user.id)
                .exclude(pk__in=blocked_ids)
                .distinct()
            )
            with transaction.atomic():
                conv = Conversation.objects.create(
                    is_group=True, name=group_name, created_by=request.user, is_request=False
                )
                ConversationMember.objects.create(
                    conversation=conv, user=request.user, accepted=True, is_admin=True
                )
                for peer in peers:
                    ConversationMember.objects.create(
                        conversation=conv, user=peer, accepted=True, is_admin=False
                    )
            return Response(ConversationSerializer(conv).data, status=status.HTTP_201_CREATED)

        peer_id = request.data.get("recipient_id")
        peer = User.objects.filter(pk=peer_id, is_active=True).first()
        if not peer or peer == request.user:
            return Response({"detail": "Valid recipient_id required."}, status=status.HTTP_400_BAD_REQUEST)
        if Block.objects.filter(Q(blocker=request.user, blocked=peer) | Q(blocker=peer, blocked=request.user)).exists():
            return Response({"detail": "Messaging blocked between users."}, status=status.HTTP_403_FORBIDDEN)
        existing = (
            Conversation.objects.filter(is_group=False, members__user=request.user)
            .filter(members__user=peer)
            .first()
        )
        if existing:
            return Response(ConversationSerializer(existing).data)
        conv = Conversation.objects.create(is_group=False, is_request=True)
        ConversationMember.objects.create(conversation=conv, user=request.user, accepted=True)
        ConversationMember.objects.create(conversation=conv, user=peer, accepted=False)
        return Response(ConversationSerializer(conv).data, status=status.HTTP_201_CREATED)


class ConversationMessagesView(APIView):
    """Only conversation/group members may read or send messages (anti-IDOR)."""

    def _check_member(self, conversation_id, user):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return None, Response({"detail": "Conversation not found."}, status=status.HTTP_404_NOT_FOUND)
        if not ConversationMember.objects.filter(conversation=conv, user=user).exists():
            raise PermissionDenied("You are not a member of this conversation.")
        return conv, None

    def get(self, request, conversation_id):
        conv, err = self._check_member(conversation_id, request.user)
        if err:
            return err
        msgs = conv.messages.select_related("sender__profile").all()
        return Response(MessageSerializer(msgs, many=True).data)

    def post(self, request, conversation_id):
        conv, err = self._check_member(conversation_id, request.user)
        if err:
            return err
        body = (request.data.get("body") or "").strip()
        if not body:
            return Response({"detail": "Message body is required."}, status=status.HTTP_400_BAD_REQUEST)
        # Sender is ALWAYS derived from the authenticated session, never client payload.
        msg = Message.objects.create(conversation=conv, sender=request.user, body=body)
        conv.save(update_fields=["updated_at"])
        return Response(MessageSerializer(msg).data, status=status.HTTP_201_CREATED)


class ConversationAcceptView(APIView):
    """Accept a pending message request."""

    def post(self, request, conversation_id):
        member = ConversationMember.objects.filter(conversation_id=conversation_id, user=request.user).first()
        if not member:
            raise PermissionDenied("You are not a member of this conversation.")
        member.accepted = True
        member.save(update_fields=["accepted"])
        conv = member.conversation
        if not conv.members.filter(accepted=False).exists():
            conv.is_request = False
            conv.save(update_fields=["is_request", "updated_at"])
        return Response(ConversationSerializer(conv).data)


class ConversationAddMembersView(APIView):
    """Add members to a group chat (group creator or group admin only)."""

    def post(self, request, conversation_id):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return Response({"detail": "Group not found."}, status=status.HTTP_404_NOT_FOUND)
        if not conv.is_group:
            return Response({"detail": "Can only add members to a group chat."}, status=status.HTTP_400_BAD_REQUEST)
        requester = ConversationMember.objects.filter(conversation=conv, user=request.user).first()
        if not requester or (not requester.is_admin and conv.created_by_id != request.user.id):
            raise PermissionDenied("Only group admins can add members.")

        raw_ids = request.data.get("member_ids") or []
        if not isinstance(raw_ids, list) or not raw_ids:
            return Response({"detail": "member_ids list is required."}, status=status.HTTP_400_BAD_REQUEST)

        blocked_ids = set(
            Block.objects.filter(blocker=request.user).values_list("blocked_id", flat=True)
        ) | set(
            Block.objects.filter(blocked=request.user).values_list("blocker_id", flat=True)
        )
        peers = User.objects.filter(pk__in=raw_ids, is_active=True).exclude(pk__in=blocked_ids)
        for peer in peers:
            ConversationMember.objects.get_or_create(
                conversation=conv, user=peer, defaults={"accepted": True, "is_admin": False}
            )
        conv.save(update_fields=["updated_at"])
        return Response(ConversationSerializer(conv).data, status=status.HTTP_200_OK)


class ConversationLeaveView(APIView):
    """Leave a group chat (removes caller from membership so they can no longer access messages)."""

    def post(self, request, conversation_id):
        conv = Conversation.objects.filter(pk=conversation_id).first()
        if not conv:
            return Response({"detail": "Group not found."}, status=status.HTTP_404_NOT_FOUND)
        if not conv.is_group:
            return Response({"detail": "Leave is only supported for group chats."}, status=status.HTTP_400_BAD_REQUEST)
        member = ConversationMember.objects.filter(conversation=conv, user=request.user).first()
        if not member:
            raise PermissionDenied("You are not a member of this group.")
        member.delete()
        return Response({"detail": "Left group."}, status=status.HTTP_200_OK)
