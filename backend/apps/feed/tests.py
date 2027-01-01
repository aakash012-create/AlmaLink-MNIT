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
                "media_url": "https://linkup-mnit.vercel.app/ads/iphone1.png",
                "tags": ["VLTC", "Campus"],
            },
            format="json",
        )
        self.assertEqual(img.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(img.data["media"]), 1)
        self.assertEqual(img.data["media"][0]["media_type"], "image")
        self.assertEqual(img.data["media"][0]["playback_url"], "https://linkup-mnit.vercel.app/ads/iphone1.png")

        vid = self.client.post(
            "/api/v1/posts/",
            {"media_url": "https://linkup-mnit.vercel.app/reels/demo.mp4"},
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

        with patch("common.storage.urlopen", return_value=_FakeResp()) as mock_open:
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

    def test_post_author_can_delete_others_comment(self):
        commenter = User.objects.create_user(
            email="commenter@mnit.ac.in", password="StrongPassword#2026", email_verified=True
        )
        outsider = User.objects.create_user(
            email="outsider@mnit.ac.in", password="StrongPassword#2026", email_verified=True
        )
        post = self.client.post("/api/v1/posts/", {"body": "Campus event"}, format="json")
        pid = post.data["id"]

        self.client.force_authenticate(user=commenter)
        comment = self.client.post(f"/api/v1/posts/{pid}/comments/", {"body": "Nice!"}, format="json")
        self.assertEqual(comment.status_code, status.HTTP_201_CREATED)
        cid = comment.data["id"]

        self.client.force_authenticate(user=outsider)
        self.assertEqual(self.client.delete(f"/api/v1/comments/{cid}/").status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.user)
        self.assertEqual(self.client.delete(f"/api/v1/comments/{cid}/").status_code, status.HTTP_204_NO_CONTENT)

    def test_tag_filter_exact_case_insensitive(self):
        self.client.post("/api/v1/posts/", {"body": "AI workshop", "tags": ["AI"]}, format="json")
        self.client.post("/api/v1/posts/", {"body": "AIDE club", "tags": ["AIDE"]}, format="json")
        res = self.client.get("/api/v1/posts/?tag=ai")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = res.data["results"] if isinstance(res.data, dict) else res.data
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["body"], "AI workshop")
