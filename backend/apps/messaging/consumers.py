"""Authenticated WebSocket chat consumer (/ws/chat/{conversation_id}/)."""
import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from .models import Conversation, ConversationMember, Message


class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        user = self.scope.get("user")
        self.conversation_id = self.scope["url_route"]["kwargs"]["conversation_id"]
        if not user or not user.is_authenticated:
            await self.close(code=4401)
            return
        is_member = await self._is_member(self.conversation_id, user.id)
        if not is_member:
            await self.close(code=4403)
            return
        self.group_name = f"chat_{self.conversation_id}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        user = self.scope.get("user")
        if not user or not user.is_authenticated or not text_data:
            return
        if not await self._is_member(self.conversation_id, user.id):
            await self.close(code=4403)
            return
        try:
            payload = json.loads(text_data)
        except json.JSONDecodeError:
            return
        body = (payload.get("body") or "").strip()
        if not body:
            return
        msg_data = await self._save_message(self.conversation_id, user.id, body)
        await self.channel_layer.group_send(
            self.group_name, {"type": "chat.message", "message": msg_data}
        )

    async def chat_message(self, event):
        await self.send(text_data=json.dumps(event["message"]))

    @database_sync_to_async
    def _is_member(self, conversation_id, user_id) -> bool:
        return ConversationMember.objects.filter(conversation_id=conversation_id, user_id=user_id).exists()

    @database_sync_to_async
    def _save_message(self, conversation_id, user_id, body: str) -> dict:
        conv = Conversation.objects.get(pk=conversation_id)
        msg = Message.objects.create(conversation=conv, sender_id=user_id, body=body)
        conv.save(update_fields=["updated_at"])
        name = getattr(msg.sender.profile, "display_name", msg.sender.email) if hasattr(msg.sender, "profile") else msg.sender.email
        return {
            "id": str(msg.id),
            "conversation": str(conv.id),
            "sender_id": str(user_id),
            "sender_name": name,
            "body": msg.body,
            "created_at": msg.created_at.isoformat(),
        }
