"""Authenticated WebSocket chat consumer (/ws/chat/{conversation_id}/)."""
import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from apps.notifications.models import Notification
from apps.notifications.push import send_push_to_users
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
        if not isinstance(payload, dict):
            return
        if payload.get("type") == "typing":
            sender_name = await self._display_name(user.id)
            await self.channel_layer.group_send(
                self.group_name,
                {
                    "type": "chat.event",
                    "message": {"event": "typing", "user_id": str(user.id), "sender_name": sender_name},
                },
            )
            return
        body = (payload.get("body") or "").strip()
        if not body:
            return
        reply_to_id = payload.get("reply_to") or None
        msg_data = await self._save_message(self.conversation_id, user.id, body, reply_to_id)
        if msg_data is None:
            return
        await self.channel_layer.group_send(
            self.group_name, {"type": "chat.message", "message": msg_data}
        )

    async def chat_message(self, event):
        await self.send(text_data=json.dumps(event["message"]))

    async def chat_event(self, event):
        await self.send(text_data=json.dumps(event["message"]))

    @database_sync_to_async
    def _is_member(self, conversation_id, user_id) -> bool:
        return ConversationMember.objects.filter(conversation_id=conversation_id, user_id=user_id).exists()

    @database_sync_to_async
    def _display_name(self, user_id) -> str:
        from apps.profiles.models import Profile
        profile = Profile.objects.filter(user_id=user_id).only("display_name").first()
        return (profile.display_name if profile and profile.display_name else "Member")

    @database_sync_to_async
    def _save_message(self, conversation_id, user_id, body: str, reply_to_id=None):
        conv = Conversation.objects.get(pk=conversation_id)
        member = ConversationMember.objects.select_related("user").filter(conversation=conv, user_id=user_id).first()
        if not member:
            return None
        if conv.is_broadcast and not (
            member.is_admin or member.user.is_superuser or getattr(member.user, "role", "") in ("admin", "moderator")
        ):
            return None
        reply_target = None
        if reply_to_id:
            reply_target = (
                Message.objects.select_related("sender__profile")
                .prefetch_related("attachments")
                .filter(pk=reply_to_id, conversation=conv)
                .first()
            )
        msg = Message.objects.create(
            conversation=conv, sender_id=user_id, body=body, reply_to=reply_target
        )
        conv.save(update_fields=["updated_at"])
        name = getattr(msg.sender.profile, "display_name", msg.sender.email) if hasattr(msg.sender, "profile") else msg.sender.email

        # Create in-app notifications for unmuted members
        try:
            recipient_ids = list(
                ConversationMember.objects.filter(conversation=conv, is_muted=False)
                .exclude(user_id=user_id)
                .values_list("user_id", flat=True)
            )
            if recipient_ids:
                title = (
                    conv.name or "All MNIT Broadcast"
                    if conv.is_broadcast
                    else (f"{name} in {conv.name or 'Group Chat'}" if conv.is_group else f"New message from {name}")
                )
                event_type = "broadcast_message" if conv.is_broadcast else ("group_message" if conv.is_group else "direct_message")
                Notification.objects.bulk_create([
                    Notification(recipient_id=rid, event_type=event_type, title=title[:140], body=body[:260])
                    for rid in recipient_ids
                ])
                send_push_to_users(
                    recipient_ids,
                    title=title[:140],
                    body=body[:260],
                    data={"open_path": "/messages", "event_type": event_type},
                )
        except Exception:
            pass

        reply_preview = None
        if reply_target:
            r_name = (
                getattr(reply_target.sender.profile, "display_name", reply_target.sender.email)
                if hasattr(reply_target.sender, "profile")
                else reply_target.sender.email
            )
            if reply_target.is_deleted:
                r_body = "This message was deleted"
                r_kind = None
            else:
                first_att = reply_target.attachments.first()
                r_kind = first_att.kind if first_att else None
                r_body = reply_target.body.strip()[:120]
                if not r_body and first_att:
                    r_body = {"image": "Photo", "video": "Video", "audio": "Voice message"}.get(
                        first_att.kind, first_att.file_name or "File"
                    )
            reply_preview = {
                "id": str(reply_target.id),
                "sender_name": r_name,
                "body": r_body,
                "kind": r_kind,
                "is_deleted": reply_target.is_deleted,
            }

        return {
            "id": str(msg.id),
            "conversation": str(conv.id),
            "sender_id": str(user_id),
            "sender_name": name,
            "body": msg.body,
            "reply_to": str(reply_target.id) if reply_target else None,
            "reply_preview": reply_preview,
            "attachments": [],
            "reactions": [],
            "edited_at": None,
            "is_deleted": False,
            "created_at": msg.created_at.isoformat(),
        }
