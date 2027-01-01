from datetime import timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.campus_live.models import Story
from apps.messaging.views import ensure_broadcast_conversation
from apps.notifications.models import Notification
from apps.profiles.models import Profile


class CampusLiveTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(email="alice@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.alice, display_name="Alice", department="CSE")
        self.bob = User.objects.create_user(email="bob@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=self.bob, display_name="Bob", department="ECE")

    def test_story_create_view_expiry_and_delete(self):
        self.client.force_authenticate(user=self.alice)
        # Text snap
        s1 = self.client.post(
            "/api/v1/stories/",
            {"caption": "Chai at canteen?", "campus_spot": "Canteen", "bg_style": "sunset"},
            format="json",
        )
        self.assertEqual(s1.status_code, status.HTTP_201_CREATED)
        sid = s1.data["id"]

        # Photo snap (local storage fallback)
        png = SimpleUploadedFile("snap.png", b"\x89PNG\r\n\x1a\n" + b"0" * 32, content_type="image/png")
        s2 = self.client.post("/api/v1/stories/", {"image": png, "caption": "OAT sunset"}, format="multipart")
        self.assertEqual(s2.status_code, status.HTTP_201_CREATED)
        self.assertTrue(s2.data["media_url"].endswith(f"/api/v1/stories/{s2.data['id']}/media/"))

        # Expire s1 manually -> excluded from feed
        Story.objects.filter(pk=sid).update(expires_at=timezone.now() - timedelta(minutes=1))

        # Bob sees only s2 as unseen, views it, then sees it marked viewed
        self.client.force_authenticate(user=self.bob)
        groups = self.client.get("/api/v1/stories/").data
        self.assertEqual(len(groups), 1)
        self.assertTrue(groups[0]["has_unseen"])
        self.assertEqual(len(groups[0]["stories"]), 1)

        viewed = self.client.post(f"/api/v1/stories/{s2.data['id']}/view/")
        self.assertEqual(viewed.status_code, status.HTTP_200_OK)
        self.assertEqual(viewed.data["views_count"], 1)
        groups_after = self.client.get("/api/v1/stories/").data
        self.assertFalse(groups_after[0]["has_unseen"])

        # Bob cannot delete Alice's story
        self.assertEqual(self.client.delete(f"/api/v1/stories/{s2.data['id']}/").status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=self.alice)
        self.assertEqual(self.client.delete(f"/api/v1/stories/{s2.data['id']}/").status_code, status.HTTP_204_NO_CONTENT)

    def test_poll_feed_and_broadcast_vote_switch_unvote(self):
        self.client.force_authenticate(user=self.alice)
        # Feed poll
        p = self.client.post(
            "/api/v1/polls/",
            {"question": "OAT hangout at 6 PM?", "options": ["Yes!", "Maybe", "Tomorrow"]},
            format="json",
        )
        self.assertEqual(p.status_code, status.HTTP_201_CREATED)
        pid = p.data["id"]
        o1, o2 = p.data["options"][0]["id"], p.data["options"][1]["id"]

        # Vote option 1
        v1 = self.client.post(f"/api/v1/polls/{pid}/vote/", {"option_id": o1}, format="json")
        self.assertEqual(v1.status_code, status.HTTP_200_OK)
        self.assertEqual(v1.data["total_votes"], 1)
        self.assertEqual(v1.data["my_option_id"], o1)
        self.assertEqual(v1.data["options"][0]["percentage"], 100)

        # Switch to option 2
        v2 = self.client.post(f"/api/v1/polls/{pid}/vote/", {"option_id": o2}, format="json")
        self.assertEqual(v2.data["total_votes"], 1)
        self.assertEqual(v2.data["my_option_id"], o2)
        self.assertEqual(v2.data["options"][1]["percentage"], 100)

        # Toggle off option 2
        v3 = self.client.post(f"/api/v1/polls/{pid}/vote/", {"option_id": o2}, format="json")
        self.assertEqual(v3.data["total_votes"], 0)
        self.assertIsNone(v3.data["my_option_id"])

        # Broadcast poll open to regular student Bob
        bc = ensure_broadcast_conversation()
        self.client.force_authenticate(user=self.bob)
        bp = self.client.post(
            "/api/v1/polls/",
            {"conversation": str(bc.id), "question": "Best fest night?", "options": ["Day 1", "Day 2"]},
            format="json",
        )
        self.assertEqual(bp.status_code, status.HTTP_201_CREATED)
        listed_bc = self.client.get(f"/api/v1/polls/?conversation={bc.id}")
        self.assertEqual(len(listed_bc.data), 1)
        # Feed list excludes conversation polls
        listed_feed = self.client.get("/api/v1/polls/")
        self.assertEqual(len(listed_feed.data), 1)

    def test_campus_ping_join_limit_and_notification(self):
        self.client.force_authenticate(user=self.alice)
        created = self.client.post(
            "/api/v1/pings/",
            {
                "category": "ride",
                "title": "Cab to Jaipur Airport",
                "location": "Main Gate -> Airport T2",
                "when_label": "Today 5:30 PM",
                "max_people": 1,
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        pid = created.data["id"]

        # Host cannot join their own ping
        self.assertEqual(self.client.post(f"/api/v1/pings/{pid}/join/").status_code, status.HTTP_400_BAD_REQUEST)

        # Bob joins -> full & host notified
        self.client.force_authenticate(user=self.bob)
        j = self.client.post(f"/api/v1/pings/{pid}/join/")
        self.assertEqual(j.status_code, status.HTTP_200_OK)
        self.assertEqual(j.data["joined_count"], 1)
        self.assertTrue(j.data["is_joined"])
        self.assertTrue(j.data["is_full"])
        self.assertEqual(Notification.objects.filter(recipient=self.alice, event_type="ping_join").count(), 1)

        # Third user rejected while full
        carol = User.objects.create_user(email="carol@mnit.ac.in", password="StrongPassword#2026", email_verified=True)
        Profile.objects.create(user=carol, display_name="Carol")
        self.client.force_authenticate(user=carol)
        self.assertEqual(self.client.post(f"/api/v1/pings/{pid}/join/").status_code, status.HTTP_400_BAD_REQUEST)

        # Bob leaves -> open again
        self.client.force_authenticate(user=self.bob)
        un = self.client.post(f"/api/v1/pings/{pid}/join/")
        self.assertEqual(un.data["joined_count"], 0)
        self.assertFalse(un.data["is_full"])
