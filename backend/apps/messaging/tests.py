from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.profiles.models import Profile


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
