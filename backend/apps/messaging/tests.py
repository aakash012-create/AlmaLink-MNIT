import json
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.notifications.models import Notification
from apps.profiles.models import Profile


class BroadcastAndAlumniFilterTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="owner@mnit.ac.in", password="StrongPassword#2026", role="admin", is_staff=True, is_superuser=True, email_verified=True
        )
        Profile.objects.create(user=self.admin, display_name="Owner")
        self.student = User.objects.create_user(email="stu@mnit.ac.in", password="StrongPassword#2026", role="student", email_verified=True)
        Profile.objects.create(user=self.student, display_name="Student One")
        self.student2 = User.objects.create_user(email="stu2@mnit.ac.in", password="StrongPassword#2026", role="student", email_verified=True)
        Profile.objects.create(user=self.student2, display_name="Student Two")
        self.alum = User.objects.create_user(
            email="alum@mnit.ac.in", password="StrongPassword#2026", role="alumni", verification_status="verified_alumni", email_verified=True
        )
        Profile.objects.create(user=self.alum, display_name="Real Alumnus")

    def test_alumni_list_excludes_students_visiting_alumni_me(self):
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.get("/api/v1/alumni/me/").status_code, status.HTTP_200_OK)

        # Even if a student manually PATCHed alumni/me, they must NOT show until role='alumni' or verified_alumni.
        self.client.patch("/api/v1/alumni/me/", {"current_company": "Test"}, format="json")

        self.client.force_authenticate(user=self.alum)
        self.client.patch("/api/v1/alumni/me/", {"current_company": "Google"}, format="json")

        res = self.client.get("/api/v1/alumni/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = res.data["results"] if isinstance(res.data, dict) else res.data
        names = [r["display_name"] for r in rows]
        self.assertEqual(names, ["Real Alumnus"])

    def test_broadcast_channel_mute_and_notifications(self):
        self.client.force_authenticate(user=self.student)
        convs = self.client.get("/api/v1/conversations/")
        self.assertEqual(convs.status_code, status.HTTP_200_OK)
        rows = convs.data["results"] if isinstance(convs.data, dict) else convs.data
        bc = [c for c in rows if c.get("is_broadcast")]
        self.assertEqual(len(bc), 1)
        bc_id = bc[0]["id"]
        self.assertEqual(len(bc[0]["members"]), 4)

        # Student CAN post & pin in All MNIT Broadcast, cannot leave, CAN mute
        self.assertEqual(self.client.post(f"/api/v1/conversations/{bc_id}/leave/").status_code, status.HTTP_400_BAD_REQUEST)
        muted = self.client.post(f"/api/v1/conversations/{bc_id}/mute/", {"is_muted": True}, format="json")
        self.assertEqual(muted.status_code, status.HTTP_200_OK)
        stu_sent = self.client.post(f"/api/v1/conversations/{bc_id}/messages/", {"body": "Hey everyone!"}, format="json")
        self.assertEqual(stu_sent.status_code, status.HTTP_201_CREATED)
        pin_res = self.client.post(f"/api/v1/conversations/{bc_id}/pin/", {"message_id": stu_sent.data["id"]}, format="json")
        self.assertEqual(pin_res.status_code, status.HTTP_200_OK)
        self.assertEqual(pin_res.data["pinned_message"]["id"], stu_sent.data["id"])
        # Unpin so admin welcome test counts cleanly
        self.client.post(f"/api/v1/conversations/{bc_id}/pin/", {"message_id": None}, format="json")

        # Student2 has 1 unread broadcast message before reading
        self.client.force_authenticate(user=self.student2)
        self.assertEqual(self.client.get("/api/v1/conversations/unread-count/").data["unread_count"], 1)
        Notification.objects.all().delete()

        # Admin sends broadcast message -> student2 & alum notified, muted student NOT notified
        self.client.force_authenticate(user=self.admin)
        sent = self.client.post(f"/api/v1/conversations/{bc_id}/messages/", {"body": "Welcome everyone!"}, format="json")
        self.assertEqual(sent.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Notification.objects.filter(recipient=self.student).count(), 0)
        self.assertEqual(Notification.objects.filter(recipient=self.student2).count(), 1)
        self.assertEqual(Notification.objects.filter(recipient=self.alum).count(), 1)

        # Student2 unread count increments to 2, then drops to 0 after marking read
        self.client.force_authenticate(user=self.student2)
        self.assertEqual(self.client.get("/api/v1/conversations/unread-count/").data["unread_count"], 2)
        convs2 = self.client.get("/api/v1/conversations/")
        rows2 = convs2.data["results"] if isinstance(convs2.data, dict) else convs2.data
        bc2 = [c for c in rows2 if c["id"] == bc_id][0]
        self.assertEqual(bc2["unread_count"], 2)
        self.assertEqual(self.client.post(f"/api/v1/conversations/{bc_id}/read/").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get("/api/v1/conversations/unread-count/").data["unread_count"], 0)

        # Student can still open & read all broadcast messages while muted
        self.client.force_authenticate(user=self.student)
        msgs = self.client.get(f"/api/v1/conversations/{bc_id}/messages/")
        self.assertEqual(msgs.status_code, status.HTTP_200_OK)
        self.assertEqual(len(msgs.data), 2)
        self.assertEqual(msgs.data[1]["body"], "Welcome everyone!")

        # Mark all read works
        self.client.force_authenticate(user=self.student2)
        self.assertEqual(self.client.post("/api/v1/notifications/read-all/").data["marked_read"], 1)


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

    def test_photo_url_and_cloudinary_file_upload(self):
        img_msg = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"file_url": "https://linkup-mnit.vercel.app/ads/iphone1.png", "kind": "image"},
            format="json",
        )
        self.assertEqual(img_msg.status_code, status.HTTP_201_CREATED)
        self.assertEqual(img_msg.data["attachments"][0]["kind"], "image")

        # Reject bad file extension & GIF
        bad = SimpleUploadedFile("run.exe", b"MZ", content_type="application/octet-stream")
        bad_resp = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"file": bad},
            format="multipart",
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

        gif_file = SimpleUploadedFile("meme.gif", b"GIF89a", content_type="image/gif")
        gif_resp = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"file": gif_file},
            format="multipart",
        )
        self.assertEqual(gif_resp.status_code, status.HTTP_400_BAD_REQUEST)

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
            with patch("common.storage.urlopen", return_value=_FakeResp()):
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

    def test_voice_message_webm_classified_as_audio_and_range_supported(self):
        voice = SimpleUploadedFile("voice-123.webm", b"\x1a\x45\xdf\xa3" + b"0" * 64, content_type="audio/webm;codecs=opus")
        sent = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"file": voice, "kind": "audio"},
            format="multipart",
        )
        self.assertEqual(sent.status_code, status.HTTP_201_CREATED)
        att = sent.data["attachments"][0]
        self.assertEqual(att["kind"], "audio")
        self.assertTrue(att["url"].endswith(f"/attachments/{att['id']}/"))

        # Recipient notification uses voice label
        self.assertTrue(
            Notification.objects.filter(recipient=self.bob, body="Sent a voice message").exists()
        )

        # Chat list last_message preview shows "Voice message"
        convs = self.client.get("/api/v1/conversations/")
        rows = convs.data["results"] if isinstance(convs.data, dict) else convs.data
        dm = [c for c in rows if c["id"] == str(self.cid)][0]
        self.assertEqual(dm["last_message"]["body"], "Voice message")

        # HTTP Range (206) streaming works for voice seeking
        stream = self.client.get(f"/api/v1/conversations/attachments/{att['id']}/", HTTP_RANGE="bytes=0-15")
        self.assertEqual(stream.status_code, 206)
        self.assertEqual(stream["Accept-Ranges"], "bytes")
        stream.close()

        # Reply preview shows "Voice message"
        self.client.force_authenticate(user=self.bob)
        reply = self.client.post(
            f"/api/v1/conversations/{self.cid}/messages/",
            {"body": "Got it!", "reply_to": sent.data["id"]},
            format="json",
        )
        self.assertEqual(reply.status_code, status.HTTP_201_CREATED)
        self.assertEqual(reply.data["reply_preview"]["body"], "Voice message")
        self.assertEqual(reply.data["reply_preview"]["kind"], "audio")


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

    def test_80_message_limit_applies_only_to_dms_not_groups_or_broadcast(self):
        from apps.messaging.models import Conversation, Message
        from apps.messaging.views import ensure_broadcast_conversation

        self.client.force_authenticate(user=self.creator)
        dm = self.client.post("/api/v1/conversations/", {"recipient_id": str(self.m1.id)}, format="json")
        dm_id = dm.data["id"]
        grp = self.client.post("/api/v1/conversations/", {
            "is_group": True,
            "name": "Full History Group",
            "member_ids": [str(self.m1.id)],
        }, format="json")
        grp_id = grp.data["id"]
        bc = ensure_broadcast_conversation()

        for conv in (Conversation.objects.get(pk=dm_id), Conversation.objects.get(pk=grp_id), bc):
            Message.objects.bulk_create([
                Message(conversation=conv, sender=self.creator, body=f"msg-{i}")
                for i in range(85)
            ])

        dm_msgs = self.client.get(f"/api/v1/conversations/{dm_id}/messages/")
        self.assertEqual(dm_msgs.status_code, status.HTTP_200_OK)
        self.assertEqual(len(dm_msgs.data), 80)
        self.assertEqual(dm_msgs.data[0]["body"], "msg-5")
        self.assertEqual(dm_msgs.data[-1]["body"], "msg-84")

        grp_msgs = self.client.get(f"/api/v1/conversations/{grp_id}/messages/")
        self.assertEqual(grp_msgs.status_code, status.HTTP_200_OK)
        self.assertEqual(len(grp_msgs.data), 85)

        bc_msgs = self.client.get(f"/api/v1/conversations/{bc.id}/messages/")
        self.assertEqual(bc_msgs.status_code, status.HTTP_200_OK)
        self.assertEqual(len(bc_msgs.data), 85)

    def test_reactions_pin_and_read_receipt(self):
        self.client.force_authenticate(user=self.creator)
        dm = self.client.post("/api/v1/conversations/", {"recipient_id": str(self.m1.id)}, format="json")
        cid = dm.data["id"]
        sent = self.client.post(f"/api/v1/conversations/{cid}/messages/", {"body": "Important notice"}, format="json")
        mid = sent.data["id"]

        # React toggles on, changes, and toggles off
        r1 = self.client.post(f"/api/v1/conversations/{cid}/messages/{mid}/react/", {"emoji": "❤️"}, format="json")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(r1.data["reactions"][0]["emoji"], "❤️")
        self.assertEqual(r1.data["reactions"][0]["count"], 1)
        r2 = self.client.post(f"/api/v1/conversations/{cid}/messages/{mid}/react/", {"emoji": "❤️"}, format="json")
        self.assertEqual(r2.data["reactions"], [])

        # Pin & unpin
        p1 = self.client.post(f"/api/v1/conversations/{cid}/pin/", {"message_id": mid}, format="json")
        self.assertEqual(p1.status_code, status.HTTP_200_OK)
        self.assertEqual(p1.data["pinned_message"]["id"], mid)
        p2 = self.client.post(f"/api/v1/conversations/{cid}/pin/", {"message_id": mid}, format="json")
        self.assertIsNone(p2.data["pinned_message"])

        # Mark read stores last_read_at
        self.client.force_authenticate(user=self.m1)
        read_res = self.client.post(f"/api/v1/conversations/{cid}/read/")
        self.assertEqual(read_res.status_code, status.HTTP_200_OK)
        self.assertIn("last_read_at", read_res.data)
