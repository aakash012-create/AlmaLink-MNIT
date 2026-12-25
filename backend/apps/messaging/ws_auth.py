"""JWT query-string middleware for WebSocket authentication."""
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User


@database_sync_to_async
def _get_user_from_token(token_str: str):
    try:
        token = AccessToken(token_str)
        user = User.objects.filter(id=token["user_id"], is_active=True).first()
        return user or AnonymousUser()
    except Exception:
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    async def __call__(self, scope, receive, send):
        qs = parse_qs(scope.get("query_string", b"").decode("utf-8"))
        token_list = qs.get("token", [])
        scope["user"] = await _get_user_from_token(token_list[0]) if token_list else AnonymousUser()
        return await super().__call__(scope, receive, send)
