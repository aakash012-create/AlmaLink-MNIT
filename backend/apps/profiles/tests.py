from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.profiles.models import Profile


class ProfileAvatarTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="avatar@mnit.ac.in", password="StrongPassword#2026", email_verified=True
        )
        Profile.objects.create(user=self.user, display_name="Avatar User", department="ECE")
        self.client.force_authenticate(user=self.user)

    def test_upload_stream_propagate_and_delete_avatar(self):
        # Reject unsupported extension & SVG
        bad = SimpleUploadedFile("bad.svg", b"<svg/>", content_type="image/svg+xml")
        self.assertEqual(
            self.client.post("/api/v1/profile/me/avatar/", {"avatar": bad}, format="multipart").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Upload valid PNG (local fallback when Cloudinary/R2 not configured)
        png = SimpleUploadedFile("me.png", b"\x89PNG\r\n\x1a\n" + b"0" * 32, content_type="image/png")
        up = self.client.post("/api/v1/profile/me/avatar/", {"avatar": png}, format="multipart")
        self.assertEqual(up.status_code, status.HTTP_200_OK)
        self.assertTrue(up.data["avatar_url"].endswith(f"/api/v1/profile/{self.user.id}/avatar/"))

        # Stream endpoint serves the image publicly
        stream = self.client.get(f"/api/v1/profile/{self.user.id}/avatar/")
        self.assertEqual(stream.status_code, status.HTTP_200_OK)
        stream.close()

        # Propagates to feed post author_avatar_url (fetch via GET for fresh user->profile relation)
        post = self.client.post("/api/v1/posts/", {"body": "Hello"}, format="json")
        self.assertEqual(post.status_code, status.HTTP_201_CREATED)
        listed = self.client.get("/api/v1/posts/")
        rows = listed.data["results"] if isinstance(listed.data, dict) else listed.data
        self.assertTrue(rows[0]["author_avatar_url"].endswith(f"/api/v1/profile/{self.user.id}/avatar/"))

        # Delete removes avatar cleanly
        deleted = self.client.delete("/api/v1/profile/me/avatar/")
        self.assertEqual(deleted.status_code, status.HTTP_200_OK)
        self.assertEqual(deleted.data["avatar_url"], "")
        self.assertEqual(self.client.get(f"/api/v1/profile/{self.user.id}/avatar/").status_code, status.HTTP_404_NOT_FOUND)
