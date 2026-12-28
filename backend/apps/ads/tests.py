from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.ads.models import AdCampaign


class AdsManagerTests(APITestCase):
    def setUp(self):
        self.student = User.objects.create_user(
            email="student@mnit.ac.in", password="StrongPassword#2026", role=User.Role.STUDENT, email_verified=True,
        )
        self.owner = User.objects.create_superuser(
            email="owner@mnit.ac.in", password="OwnerStrongPassword#2026",
        )

    def test_ads_lifecycle_permissions_and_tracking(self):
        # Students cannot create or manage ads.
        self.client.force_authenticate(user=self.student)
        forbidden = self.client.post("/api/v1/admin/ads/", {
            "sponsor_name": "Bad Sponsor", "title": "Hack", "target_url": "https://example.com",
        }, format="json")
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        # Owner creates a feed ad and a paused ad; javascript: URL rejected.
        self.client.force_authenticate(user=self.owner)
        bad_url = self.client.post("/api/v1/admin/ads/", {
            "sponsor_name": "Bad", "title": "XSS", "target_url": "javascript:alert(1)",
        }, format="json")
        self.assertEqual(bad_url.status_code, status.HTTP_400_BAD_REQUEST)

        created = self.client.post("/api/v1/admin/ads/", {
            "sponsor_name": "Jaipur Bookstore",
            "title": "20% off Semester Books",
            "body": "Valid near Malviya Nagar.",
            "cta_label": "Visit Offer",
            "target_url": "https://example.com/books",
            "placement": "feed_inline",
            "is_active": True,
            "priority": 10,
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        ad_id = created.data["id"]

        self.client.post("/api/v1/admin/ads/", {
            "sponsor_name": "Paused Brand",
            "title": "Hidden",
            "target_url": "https://example.com/hidden",
            "placement": "feed_inline",
            "is_active": False,
        }, format="json")

        # Student sees only active ads matching placement, and tracks impressions/clicks.
        self.client.force_authenticate(user=self.student)
        feed_ads = self.client.get("/api/v1/ads/?placement=feed_inline")
        self.assertEqual(feed_ads.status_code, status.HTTP_200_OK)
        self.assertEqual(len(feed_ads.data), 1)
        self.assertEqual(feed_ads.data[0]["sponsor_name"], "Jaipur Bookstore")

        chat_ads = self.client.get("/api/v1/ads/?placement=chat_list")
        self.assertEqual(len(chat_ads.data), 0)

        self.assertEqual(self.client.post(f"/api/v1/ads/{ad_id}/impression/").status_code, status.HTTP_200_OK)
        click = self.client.post(f"/api/v1/ads/{ad_id}/click/")
        self.assertEqual(click.status_code, status.HTTP_200_OK)
        self.assertEqual(click.data["target_url"], "https://example.com/books")

        ad = AdCampaign.objects.get(pk=ad_id)
        self.assertEqual(ad.impressions, 1)
        self.assertEqual(ad.clicks, 1)
        self.assertEqual(ad.ctr_percent, 100.0)
