"""Optional Firebase Cloud Messaging (HTTP v1) push sender.

Uses pure Python stdlib HTTPS + cryptography RS256 JWT (zero firebase-admin bloat).
Firebase Spark plan is free with no credit card required.
When FIREBASE_SERVICE_ACCOUNT_JSON / FIREBASE_SERVICE_ACCOUNT_FILE are blank,
send_push_to_users() safely returns 0 without affecting chat requests.
"""

import base64
import json
import logging
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings

logger = logging.getLogger(__name__)

_FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
_TOKEN_URL = "https://oauth2.googleapis.com/token"
_cached_token: dict[str, object] = {"token": "", "expires_at": 0.0, "project_id": ""}


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _load_service_account() -> dict | None:
    raw_json = (getattr(settings, "FIREBASE_SERVICE_ACCOUNT_JSON", "") or "").strip()
    if raw_json:
        try:
            data = json.loads(raw_json)
            if isinstance(data, dict) and data.get("client_email") and data.get("private_key") and data.get("project_id"):
                return data
        except ValueError as exc:
            logger.warning("Invalid FIREBASE_SERVICE_ACCOUNT_JSON: %s", exc)
            return None

    sa_file = (getattr(settings, "FIREBASE_SERVICE_ACCOUNT_FILE", "") or "").strip()
    if sa_file:
        try:
            with open(sa_file, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, dict) and data.get("client_email") and data.get("private_key") and data.get("project_id"):
                return data
        except OSError as exc:
            logger.warning("Could not read FIREBASE_SERVICE_ACCOUNT_FILE: %s", exc)
            return None
        except ValueError as exc:
            logger.warning("Invalid JSON in FIREBASE_SERVICE_ACCOUNT_FILE: %s", exc)
            return None

    return None


def fcm_configured() -> bool:
    return _load_service_account() is not None


def _get_access_token(sa: dict) -> str:
    now = time.time()
    if (
        _cached_token["token"]
        and _cached_token["project_id"] == sa["project_id"]
        and float(_cached_token["expires_at"]) > now + 60
    ):
        return str(_cached_token["token"])

    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    header = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    iat = int(now)
    claim = _b64url(
        json.dumps(
            {
                "iss": sa["client_email"],
                "scope": _FCM_SCOPE,
                "aud": _TOKEN_URL,
                "iat": iat,
                "exp": iat + 3600,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header}.{claim}".encode("ascii")
    private_key = serialization.load_pem_private_key(sa["private_key"].encode("utf-8"), password=None)
    signature = private_key.sign(signing_input, padding.PKCS1v15(), hashes.SHA256())
    assertion = f"{header}.{claim}.{_b64url(signature)}"

    form = urlencode(
        {"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion}
    ).encode("utf-8")
    req = Request(_TOKEN_URL, data=form, headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
    with urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    token = data.get("access_token", "")
    if not token:
        raise RuntimeError("OAuth2 token endpoint did not return access_token.")
    expires_in = int(data.get("expires_in", 3600))
    _cached_token["token"] = token
    _cached_token["expires_at"] = now + expires_in
    _cached_token["project_id"] = sa["project_id"]
    return token


def send_push_to_users(
    user_ids,
    title: str,
    body: str,
    data: dict[str, str] | None = None,
) -> int:
    """Send FCM HTTP v1 notification to all registered devices for user_ids."""
    if not user_ids:
        return 0
    sa = _load_service_account()
    if not sa:
        return 0

    from .models import DeviceToken

    tokens = list(DeviceToken.objects.filter(user_id__in=list(user_ids)).values_list("id", "token"))
    if not tokens:
        return 0

    try:
        access_token = _get_access_token(sa)
    except Exception as exc:
        logger.warning("FCM OAuth2 token fetch failed: %s", exc)
        return 0

    endpoint = f"https://fcm.googleapis.com/v1/projects/{sa['project_id']}/messages:send"
    str_data = {str(k): str(v) for k, v in (data or {}).items()}
    sent = 0
    dead_ids = []

    for token_id, device_token in tokens:
        payload = {
            "message": {
                "token": device_token,
                "notification": {
                    "title": title[:140],
                    "body": body[:280],
                },
                "data": str_data,
                "android": {
                    "priority": "HIGH",
                    "notification": {
                        "channel_id": "almalink_messages",
                        "sound": "default",
                        "click_action": "FLUTTER_NOTIFICATION_CLICK",
                    },
                },
                "apns": {
                    "headers": {
                        "apns-priority": "10",
                        "apns-push-type": "alert",
                    },
                    "payload": {
                        "aps": {
                            "alert": {
                                "title": title[:140],
                                "body": body[:280],
                            },
                            "sound": "default",
                            "badge": 1,
                            "mutable-content": 1,
                            "interruption-level": "time-sensitive",
                        }
                    },
                },
            }
        }
        req = Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urlopen(req, timeout=8) as resp:
                if getattr(resp, "status", 200) < 300:
                    sent += 1
        except HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="ignore")[:240]
            if exc.code == 404 or "UNREGISTERED" in err_body or "NOT_FOUND" in err_body:
                dead_ids.append(token_id)
            else:
                logger.warning("FCM send failed (%s): %s", exc.code, err_body)
        except (URLError, TimeoutError, ValueError) as exc:
            logger.warning("FCM send error: %s", exc)

    if dead_ids:
        DeviceToken.objects.filter(id__in=dead_ids).delete()
    return sent
