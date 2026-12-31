import io
import json
from unittest.mock import patch
from urllib.error import HTTPError

from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.notifications.models import DeviceToken
from apps.notifications.push import _cached_token, send_push_to_users


class _FakeResp(io.BytesIO):
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class PushNotificationTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="push@mnit.ac.in", password="StrongPassword#2026", email_verified=True
        )
        _cached_token["token"] = ""
        _cached_token["expires_at"] = 0.0
        _cached_token["project_id"] = ""

    def test_register_device_token_api(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.post(
            "/api/v1/notifications/device-token/",
            {"token": "fcm-token-abc", "platform": "android"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(DeviceToken.objects.filter(user=self.user, token="fcm-token-abc").exists())

    @override_settings(FIREBASE_SERVICE_ACCOUNT_JSON="", FIREBASE_SERVICE_ACCOUNT_FILE="")
    def test_send_push_noop_when_unconfigured(self):
        DeviceToken.objects.create(user=self.user, token="tok-1", platform="android")
        with patch("apps.notifications.push.urlopen") as mock_open:
            sent = send_push_to_users([self.user.id], "Title", "Body")
        self.assertEqual(sent, 0)
        mock_open.assert_not_called()

    def test_send_push_sends_and_cleans_unregistered_token(self):
        DeviceToken.objects.create(user=self.user, token="good-tok", platform="android")
        DeviceToken.objects.create(user=self.user, token="dead-tok", platform="android")
        fake_sa = json.dumps({
            "project_id": "almalink-demo",
            "client_email": "fcm@almalink-demo.iam.gserviceaccount.com",
            "private_key": "FAKE",
        })
        seen_payloads = []

        def fake_urlopen(req, timeout=8):
            body = json.loads(req.data.decode("utf-8"))
            seen_payloads.append((req.full_url, req.get_header("Authorization"), body))
            if body["message"]["token"] == "dead-tok":
                raise HTTPError(
                    req.full_url,
                    404,
                    "Not Found",
                    None,
                    io.BytesIO(b'{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}'),
                )
            return _FakeResp(b'{"name":"projects/almalink-demo/messages/1"}')

        with override_settings(FIREBASE_SERVICE_ACCOUNT_JSON=fake_sa):
            with patch("apps.notifications.push._get_access_token", return_value="oauth-access-123"):
                with patch("apps.notifications.push.urlopen", side_effect=fake_urlopen):
                    sent = send_push_to_users(
                        [self.user.id],
                        "New message from Anmol",
                        "Hii",
                        data={"open_path": "/messages"},
                    )

        self.assertEqual(sent, 1)
        self.assertEqual(len(seen_payloads), 2)
        self.assertEqual(seen_payloads[0][0], "https://fcm.googleapis.com/v1/projects/almalink-demo/messages:send")
        self.assertEqual(seen_payloads[0][1], "Bearer oauth-access-123")
        self.assertEqual(seen_payloads[0][2]["message"]["android"]["notification"]["channel_id"], "almalink_messages")
        self.assertEqual(seen_payloads[0][2]["message"]["apns"]["headers"]["apns-priority"], "10")
        self.assertEqual(seen_payloads[0][2]["message"]["apns"]["payload"]["aps"]["sound"], "default")
        self.assertTrue(DeviceToken.objects.filter(token="good-tok").exists())
        self.assertFalse(DeviceToken.objects.filter(token="dead-tok").exists())
