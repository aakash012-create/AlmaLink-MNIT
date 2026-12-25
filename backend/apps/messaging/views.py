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
        peer_id = request.data.get("recipient_id")
        peer = User.objects.filter(pk=peer_id, is_active=True).first()
        if not peer or peer == request.user:
            return Response({"detail": "Valid recipient_id required."}, status=status.HTTP_400_BAD_REQUEST)
        if Block.objects.filter(Q(blocker=request.user, blocked=peer) | Q(blocker=peer, blocked=request.user)).exists():
            return Response({"detail": "Messaging blocked between users."}, status=status.HTTP_403_FORBIDDEN)
        existing = (
            Conversation.objects.filter(members__user=request.user)
            .filter(members__user=peer)
            .first()
        )
        if existing:
            return Response(ConversationSerializer(existing).data)
        conv = Conversation.objects.create(is_request=True)
        ConversationMember.objects.create(conversation=conv, user=request.user, accepted=True)
        ConversationMember.objects.create(conversation=conv, user=peer, accepted=False)
        return Response(ConversationSerializer(conv).data, status=status.HTTP_201_CREATED)


class ConversationMessagesView(APIView):
    """Only conversation members may read or send messages (anti-IDOR)."""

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
