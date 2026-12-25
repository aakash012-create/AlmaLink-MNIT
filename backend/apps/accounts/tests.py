"""Comprehensive security, privacy, lifecycle & API tests (Blueprint Pages 8–12)."""
from django.core import mail
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import EmailVerificationCode, User
from apps.messaging.models import Conversation, ConversationMember
from apps.opportunities.models import Application, Opportunity
from apps.profiles.models import Profile


@override_settings(DEBUG=True)
class BlueprintSecurityAndFlowTests(APITestCase):
    def setUp(self):
        self.student = User.objects.create_user(
            email="student@example.com", password="StrongPassword#2026",
            role=User.Role.STUDENT, verification_status=User.VerificationStatus.VERIFIED_STUDENT, email_verified=True,
        )
        Profile.objects.create(
            user=self.student, display_name="Aarav Verma", department="CSE",
            admission_year=2023, graduation_year=2027,
            private_phone="+91-9999999999", enrollment_ref="SECRET-ENROLL-001", show_email=False,
        )

        self.other = User.objects.create_user(
            email="other@example.com", password="StrongPassword#2026",
            role=User.Role.STUDENT, verification_status=User.VerificationStatus.VERIFIED_STUDENT, email_verified=True,
        )
        Profile.objects.create(user=self.other, display_name="Maya Singh", department="ECE", admission_year=2022, graduation_year=2026)

        self.outsider = User.objects.create_user(
            email="outsider@example.com", password="StrongPassword#2026",
            role=User.Role.STUDENT, verification_status=User.VerificationStatus.VERIFIED_STUDENT, email_verified=True,
        )
        Profile.objects.create(user=self.outsider, display_name="Intruder Test", department="ME", admission_year=2024)

        self.mod = User.objects.create_user(
            email="mod@example.com", password="StrongPassword#2026",
            role=User.Role.MODERATOR, verification_status=User.VerificationStatus.VERIFIED_ALUMNI, email_verified=True,
        )
        Profile.objects.create(user=self.mod, display_name="Moderator User", department="Admin")

    def test_register_and_verify_email_flow(self):
        res = self.client.post("/api/v1/auth/register/", {
            "email": "fresh@example.com",
            "password": "StrongPassword#2026",
            "display_name": "Kiran Patel",
            "department": "Civil",
            "admission_year": 2024,
        }, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        # Never expose OTP directly in HTTP JSON responses
        self.assertNotIn("dev_verification_code", res.data)
        self.assertEqual(len(mail.outbox), 1)
        code = EmailVerificationCode.objects.get(user__email="fresh@example.com").code
        self.assertIn(code, mail.outbox[0].body)
        ver = self.client.post("/api/v1/auth/verify-email/", {"email": "fresh@example.com", "code": code}, format="json")
        self.assertEqual(ver.status_code, status.HTTP_200_OK)
        self.assertTrue(ver.data["user"]["email_verified"])

    def test_public_profile_never_leaks_private_fields(self):
        self.client.force_authenticate(user=self.other)
        res = self.client.get(f"/api/v1/users/{self.student.id}/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn("private_phone", res.data)
        self.assertNotIn("enrollment_ref", res.data)
        self.assertIsNone(res.data["email"])

    def test_chat_idor_protection(self):
        conv = Conversation.objects.create(is_request=False)
        ConversationMember.objects.create(conversation=conv, user=self.student, accepted=True)
        ConversationMember.objects.create(conversation=conv, user=self.other, accepted=True)

        self.client.force_authenticate(user=self.student)
        sent = self.client.post(f"/api/v1/conversations/{conv.id}/messages/", {"body": "Hello Maya!", "sender": str(self.other.id)}, format="json")
        self.assertEqual(sent.status_code, status.HTTP_201_CREATED)
        # Sender must always come from authenticated session, never client payload.
        self.assertEqual(sent.data["sender_id"], str(self.student.id))

        # Outsider attempting to read or send must receive 403 Forbidden.
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(f"/api/v1/conversations/{conv.id}/messages/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(f"/api/v1/conversations/{conv.id}/messages/", {"body": "sneak"}, format="json").status_code, status.HTTP_403_FORBIDDEN)

    def test_student_to_alumni_transition_preserves_account(self):
        self.client.force_authenticate(user=self.student)
        sub = self.client.post("/api/v1/verification/", {"verification_type": "student_to_alumni", "note": "Graduated 2027"}, format="json")
        self.assertEqual(sub.status_code, status.HTTP_201_CREATED)
        vr_id = sub.data["id"]

        # Normal student must NOT be allowed to review verifications (privilege escalation test).
        self.assertEqual(self.client.post(f"/api/v1/admin/verifications/{vr_id}/review/", {"decision": "approved"}, format="json").status_code, status.HTTP_403_FORBIDDEN)

        # Moderator approves -> same UUID user transitions to Verified Alumni!
        self.client.force_authenticate(user=self.mod)
        rev = self.client.post(f"/api/v1/admin/verifications/{vr_id}/review/", {"decision": "approved", "review_note": "Confirmed"}, format="json")
        self.assertEqual(rev.status_code, status.HTTP_200_OK)
        self.student.refresh_from_db()
        self.assertEqual(self.student.role, User.Role.ALUMNI)
        self.assertEqual(self.student.verification_status, User.VerificationStatus.VERIFIED_ALUMNI)

    def test_duplicate_connection_and_idempotent_opportunity_apply(self):
        self.client.force_authenticate(user=self.student)
        c1 = self.client.post("/api/v1/connections/", {"receiver": str(self.other.id)}, format="json")
        c2 = self.client.post("/api/v1/connections/", {"receiver": str(self.other.id)}, format="json")
        self.assertEqual(c1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(c2.status_code, status.HTTP_409_CONFLICT)

        opp = Opportunity.objects.create(creator=self.other, title="Intern", organization="Lab", category="internship", description="Test")
        a1 = self.client.post(f"/api/v1/opportunities/{opp.id}/apply/", {"note": "First"}, format="json")
        a2 = self.client.post(f"/api/v1/opportunities/{opp.id}/apply/", {"note": "Duplicate"}, format="json")
        self.assertEqual(a1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(a2.status_code, status.HTTP_200_OK)
        self.assertEqual(Application.objects.filter(applicant=self.student, opportunity=opp).count(), 1)

    def test_block_hides_user_and_posts_and_audit_logs_require_mod(self):
        self.client.force_authenticate(user=self.other)
        self.client.post("/api/v1/posts/", {"title": "Hidden", "body": "Body"}, format="json")

        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.post("/api/v1/blocks/", {"blocked": str(self.other.id)}, format="json").status_code, status.HTTP_201_CREATED)
        feed = self.client.get("/api/v1/posts/")
        self.assertEqual(len(feed.data["results"]), 0)
        self.assertEqual(self.client.get("/api/v1/admin/audit-logs/").status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.mod)
        self.assertEqual(self.client.get("/api/v1/admin/audit-logs/").status_code, status.HTTP_200_OK)

    def test_openapi_schema_and_healthz(self):
        self.assertEqual(self.client.get("/healthz").status_code, status.HTTP_200_OK)
        schema = self.client.get("/api/schema/")
        self.assertEqual(schema.status_code, status.HTTP_200_OK)
