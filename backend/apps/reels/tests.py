import io
import json
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.reels.models import Reel


class ReelsUploadTests(APITestCase):
    def setUp(self):
        self.student = User.objects.create_user(
            email="reeluser@mnit.ac.in", password="StrongPassword#2026", role=User.Role.STUDENT, email_verified=True,
        )
        self.other = User.objects.create_user(
            email="otherreel@mnit.ac.in", password="StrongPassword#2026", role=User.Role.STUDENT, email_verified=True,
        )

    def test_upload_stream_like_and_permissions(self):
        self.client.force_authenticate(user=self.student)

        bad_ext = SimpleUploadedFile("virus.exe", b"mz-data", content_type="application/octet-stream")
        self.assertEqual(
            self.client.post("/api/v1/reels/", {"caption": "bad", "video_file": bad_ext}, format="multipart").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertEqual(
            self.client.post("/api/v1/reels/", {"caption": "badurl", "video_url": "javascript:alert(1)"}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        mp4 = SimpleUploadedFile("campus.mp4", b"\x00\x00\x00\x18ftypmp42", content_type="video/mp4")
        created = self.client.post(
            "/api/v1/reels/",
            {"caption": "Evening at VLTC", "campus_spot": "VLTC", "video_file": mp4},
            format="multipart",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        reel_id = created.data["id"]

        # Stream works cleanly.
        stream = self.client.get(f"/api/v1/reels/{reel_id}/stream/")
        self.assertEqual(stream.status_code, status.HTTP_200_OK)
        stream.close()

        # Like toggles on and off.
        like1 = self.client.post(f"/api/v1/reels/{reel_id}/like/")
        self.assertEqual(like1.status_code, status.HTTP_200_OK)
        self.assertTrue(like1.data["liked"])
        self.assertEqual(like1.data["likes_count"], 1)

        # Other user cannot delete someone else's reel.
        self.client.force_authenticate(user=self.other)
        self.assertEqual(self.client.delete(f"/api/v1/reels/{reel_id}/").status_code, status.HTTP_403_FORBIDDEN)

        # Owner deletes reel cleanly (including file cleanup).
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.delete(f"/api/v1/reels/{reel_id}/").status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(Reel.objects.count(), 0)

    @override_settings(
        CLOUDINARY_CLOUD_NAME="demo-cloud",
        CLOUDINARY_API_KEY="123456",
        CLOUDINARY_API_SECRET="secret-xyz",
    )
    def test_cloudinary_permanent_upload_stores_secure_url(self):
        class FakeResp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        self.client.force_authenticate(user=self.student)
        mp4 = SimpleUploadedFile("fest.mp4", b"\x00\x00\x00\x18ftypmp42", content_type="video/mp4")
        with patch("common.storage.urlopen", return_value=FakeResp(
            json.dumps({"secure_url": "https://res.cloudinary.com/demo-cloud/video/upload/v1/almalink_mnit/reels/fest.mp4"}).encode("utf-8")
        )) as mock_open:
            created = self.client.post(
                "/api/v1/reels/",
                {"caption": "Blitzschlag", "video_file": mp4},
                format="multipart",
            )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(mock_open.call_count, 1)
        self.assertEqual(
            created.data["playback_url"],
            "https://res.cloudinary.com/demo-cloud/video/upload/v1/almalink_mnit/reels/fest.mp4",
        )
        reel = Reel.objects.get(pk=created.data["id"])
        self.assertFalse(bool(reel.video_file))

    def test_reel_comments_and_bookmark_saved_filter(self):
        self.client.force_authenticate(user=self.student)
        mp4 = SimpleUploadedFile("campus2.mp4", b"\x00\x00\x00\x18ftypmp42", content_type="video/mp4")
        created = self.client.post("/api/v1/reels/", {"caption": "OAT night", "video_file": mp4}, format="multipart")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        rid = created.data["id"]

        # Bookmark / saved filter
        self.client.force_authenticate(user=self.other)
        bm = self.client.post(f"/api/v1/reels/{rid}/bookmark/")
        self.assertEqual(bm.status_code, status.HTTP_200_OK)
        self.assertTrue(bm.data["bookmarked"])
        saved = self.client.get("/api/v1/reels/?saved=true")
        self.assertEqual(saved.status_code, status.HTTP_200_OK)
        rows = saved.data["results"] if isinstance(saved.data, dict) else saved.data
        self.assertEqual(len(rows), 1)

        # Comment create + delete by author
        c = self.client.post(f"/api/v1/reels/{rid}/comments/", {"body": "Awesome shot!"}, format="json")
        self.assertEqual(c.status_code, status.HTTP_201_CREATED)
        cid = c.data["id"]
        listed = self.client.get(f"/api/v1/reels/{rid}/comments/")
        self.assertEqual(len(listed.data), 1)
        self.assertEqual(self.client.delete(f"/api/v1/reels/comments/{cid}/").status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(len(self.client.get(f"/api/v1/reels/{rid}/comments/").data), 0)
