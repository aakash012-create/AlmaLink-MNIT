import json
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.profiles.models import Profile


class ChatMediaEditDeleteReplyTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(email="alice@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.alice, display_name="Alice")
        self.bob = User.objects.create_user(email="bob@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.bob, display_name="Bob")
        self.outsider = User.objects.create_user(email="out2@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.outsider, display_name="Outsider")

        self.client.force_authenticate(user=self.alice)
        dm = self.client.post("/api/v1/conversations/", {"recipient_id": str(self.bob.id)}, format="json")
        self.assertEqual(dm.status_code, status.HTTP_201_CREATED)
        self.cid = dm.data["id"]

    def test_reply_edit_delete_and_permissions(self):
        # Alice sends a text message
        m1 = self.client.post(f"/api/v1/conversations/{self.cid}/messages/", {"body": "Hello Bob"}, format="json")
        self.assertEqual(m1.status_code, status.HTTP_201_CREATED)
        m1_id = m1.data["id"]

        # Bob replies to Alice
        self.client.force_authenticate(user=self.bob)
        m2 = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"body": "Hey Alice!", "reply_to": m1_id},
            format="json",
        )
        self.assertEqual(m2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(m2.data["reply_preview"]["sender_name"], "Alice")
        self.assertEqual(m2.data["reply_preview"]["body"], "Hello Bob")

        # Bob cannot edit or delete Alice's message
        self.assertEqual(
            self.client.patch(f"/api/v1/conversations/{self.cid}/messages/{m1_id}/", {"body": "hack"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/conversations/{self.cid}/messages/{m1_id}/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Alice edits her own message
        self.client.force_authenticate(user=self.alice)
        edited = self.client.patch(
            f"/api/v1/conversations/{self.cid}/messages/{m1_id}/",
            {"body": "Hello Bob! (edited)"},
            format="json",
        )
        self.assertEqual(edited.status_code, status.HTTP_200_OK)
        self.assertEqual(edited.data["body"], "Hello Bob! (edited)")
        self.assertIsNotNone(edited.data["edited_at"])

        # Alice soft-deletes her message
        deleted = self.client.delete(f"/api/v1/conversations/{self.cid}/messages/{m1_id}/")
        self.assertEqual(deleted.status_code, status.HTTP_200_OK)
        self.assertTrue(deleted.data["is_deleted"])
        self.assertEqual(deleted.data["body"], "")

    def test_gif_url_and_cloudinary_file_upload(self):
        gif_msg = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"file_url": "https://media.giphy.com/media/abc/giphy.gif", "kind": "gif"},
            format="json",
        )
        self.assertEqual(gif_msg.status_code, status.HTTP_201_CREATED)
        self.assertEqual(gif_msg.data["attachments"][0]["kind"], "gif")

        # Reject bad file extension
        bad = SimpleUploadedFile("run.exe", b"MZ", content_type="application/octet-stream")
        bad_resp = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"file": bad},
            format="multipart",
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Mock Cloudinary PDF upload
        pdf = SimpleUploadedFile("notes.pdf", b"%PDF-1.4\n", content_type="application/pdf")

        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps({"secure_url": "https://res.cloudinary.com/demo/raw/upload/notes.pdf"}).encode()

        with override_settings(CLOUDINARY_CLOUD_NAME="demo", CLOUDINARY_API_KEY="k", CLOUDINARY_API_SECRET="s"):
            with patch("apps.messaging.views.urlopen", return_value=_FakeResp()):
                up = self.client.post(
                    f"/api/v1/conversations/{self.cid}/messages/",
                    {"file": pdf, "body": "DSA notes"},
                    format="multipart",
                )
        self.assertEqual(up.status_code, status.HTTP_201_CREATED)
        self.assertEqual(up.data["attachments"][0]["kind"], "file")
        self.assertEqual(up.data["attachments"][0]["file_name"], "notes.pdf")

        # Outsider still cannot access conversation messages
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get(f"/api/v1/conversations/{self.cid}/messages/").status_code,
            status.HTTP_403_FORBIDDEN,
        )


class GroupChatTests(APITestCase):
    def setUp(self):
        self.creator = User.objects.create_user(email="c@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.creator, display_name="Creator")
        self.m1 = User.objects.create_user(email="m1@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.m1, display_name="Member One")
        self.m2 = User.objects.create_user(email="m2@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.m2, display_name="Member Two")
        self.m3 = User.objects.create_user(email="m3@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.m3, display_name="Member Three")
        self.outsider = User.objects.create_user(email="out@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.outsider, display_name="Outsider")

    def test_group_create_chat_add_leave_and_idor(self):
        self.client.force_authenticate(user=self.creator)
        created = self.client.post("/api/v1/conversations/", {
            "is_group": True,
            "name": "AIDE 2026 Squad",
            "member_ids": [str(self.m1.id), str(self.m2.id)],
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertTrue(created.data["is_group"])
        self.assertEqual(created.data["name"], "AIDE 2026 Squad")
        self.assertEqual(len(created.data["members"]), 3)
        gid = created.data["id"]

        # 1-to-1 DM between creator & m1 must NOT return the group.
        dm = self.client.post("/api/v1/conversations/", {"recipient_id": str(self.m1.id)}, format="json")
        self.assertEqual(dm.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(dm.data["id"], gid)
        self.assertFalse(dm.data["is_group"])

        # Outsider cannot read, send, or add members.
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(f"/api/v1/conversations/{gid}/messages/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(f"/api/v1/conversations/{gid}/messages/", {"body": "sneak"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(f"/api/v1/conversations/{gid}/members/", {"member_ids": [str(self.m3.id)]}, format="json").status_code, status.HTTP_403_FORBIDDEN)

        # Members talk inside the group and see sender_name.
        self.client.force_authenticate(user=self.m1)
        sent = self.client.post(f"/api/v1/conversations/{gid}/messages/", {"body": "Hi everyone!"}, format="json")
        self.assertEqual(sent.status_code, status.HTTP_201_CREATED)
        self.assertEqual(sent.data["sender_name"], "Member One")
        # Non-admin member cannot add members.
        self.assertEqual(self.client.post(f"/api/v1/conversations/{gid}/members/", {"member_ids": [str(self.m3.id)]}, format="json").status_code, status.HTTP_403_FORBIDDEN)

        # Creator adds Member Three.
        self.client.force_authenticate(user=self.creator)
        added = self.client.post(f"/api/v1/conversations/{gid}/members/", {"member_ids": [str(self.m3.id)]}, format="json")
        self.assertEqual(added.status_code, status.HTTP_200_OK)
        self.assertEqual(len(added.data["members"]), 4)

        self.client.force_authenticate(user=self.m3)
        msgs = self.client.get(f"/api/v1/conversations/{gid}/messages/")
        self.assertEqual(msgs.status_code, status.HTTP_200_OK)
        self.assertEqual(len(msgs.data), 1)
        self.assertEqual(msgs.data[0]["body"], "Hi everyone!")

        # Member Two leaves and loses access immediately.
        self.client.force_authenticate(user=self.m2)
        self.assertEqual(self.client.post(f"/api/v1/conversations/{gid}/leave/").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(f"/api/v1/conversations/{gid}/messages/").status_code, status.HTTP_403_FORBIDDEN)
