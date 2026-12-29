import json
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.profiles.models import Profile


class FeedMediaPostTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="poster@mnit.ac.in", password="StrongPassword#2026", email_verified=True
        )
        Profile.objects.create(user=self.user, display_name="Aakash", department="CSE")
        self.client.force_authenticate(user=self.user)

    def test_empty_post_rejected(self):
        resp = self.client.post("/api/v1/posts/", {"body": "   "}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_photo_and_video_url_posts(self):
        img = self.client.post(
            "/api/v1/posts/",
            {
                "body": "Campus sunset!",
                "media_url": "https://alma-link-mnit.vercel.app/ads/iphone1.png",
                "tags": ["VLTC", "Campus"],
            },
            format="json",
        )
        self.assertEqual(img.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(img.data["media"]), 1)
        self.assertEqual(img.data["media"][0]["media_type"], "image")
        self.assertEqual(img.data["media"][0]["playback_url"], "https://alma-link-mnit.vercel.app/ads/iphone1.png")

        vid = self.client.post(
            "/api/v1/posts/",
            {"media_url": "https://alma-link-mnit.vercel.app/reels/demo.mp4"},
            format="json",
        )
        self.assertEqual(vid.status_code, status.HTTP_201_CREATED)
        self.assertEqual(vid.data["media"][0]["media_type"], "video")

    @override_settings(CLOUDINARY_CLOUD_NAME="demo", CLOUDINARY_API_KEY="k", CLOUDINARY_API_SECRET="s")
    def test_multipart_photo_upload_uses_cloudinary(self):
        fake_png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
        upload = SimpleUploadedFile("campus.png", fake_png, content_type="image/png")

        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps({"secure_url": "https://res.cloudinary.com/demo/image/upload/campus.png"}).encode()

        with patch("apps.feed.views.urlopen", return_value=_FakeResp()) as mock_open:
            resp = self.client.post(
                "/api/v1/posts/",
                {"media_file": upload, "body": "Freshers night", "tags": "OAT,Blitz"},
                format="multipart",
            )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(mock_open.called)
        self.assertEqual(resp.data["tags"], ["OAT", "Blitz"])
        self.assertEqual(
            resp.data["media"][0]["playback_url"],
            "https://res.cloudinary.com/demo/image/upload/campus.png",
        )

    def test_reject_invalid_extension(self):
        bad = SimpleUploadedFile("virus.exe", b"MZ", content_type="application/octet-stream")
        resp = self.client.post("/api/v1/posts/", {"media_file": bad}, format="multipart")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
