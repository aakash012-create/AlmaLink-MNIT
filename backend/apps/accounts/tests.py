"""Comprehensive security, privacy, lifecycle & API tests (Blueprint Pages 8–12)."""
from unittest.mock import patch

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

        self.owner = User.objects.create_superuser(
            email="owner@mnit.ac.in", password="OwnerStrongPassword#2026",
        )
        Profile.objects.create(user=self.owner, display_name="App Owner", department="Admin")

    def test_register_and_verify_email_flow(self):
        res = self.client.post("/api/v1/auth/register/", {
            "email": "fresh@mnit.ac.in",
            "password": "StrongPassword#2026",
            "display_name": "Kiran Patel",
            "department": "Civil",
            "admission_year": 2024,
        }, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res.data["is_college_email"])
        self.assertTrue(res.data["requires_email_otp"])
        self.assertFalse(res.data["requires_owner_approval"])
        self.assertIsNone(res.data["tokens"])
        # Cannot log in before verifying OTP
        unver_login = self.client.post("/api/v1/auth/login/", {"email": "fresh@mnit.ac.in", "password": "StrongPassword#2026"}, format="json")
        self.assertEqual(unver_login.status_code, status.HTTP_403_FORBIDDEN)
        # Never expose OTP directly in HTTP JSON responses
        self.assertNotIn("dev_verification_code", res.data)
        self.assertEqual(len(mail.outbox), 1)
        code = EmailVerificationCode.objects.get(user__email="fresh@mnit.ac.in").code
        self.assertIn(code, mail.outbox[0].body)
        ver = self.client.post("/api/v1/auth/verify-email/", {"email": "fresh@mnit.ac.in", "code": code}, format="json")
        self.assertEqual(ver.status_code, status.HTTP_200_OK)
        self.assertTrue(ver.data["user"]["email_verified"])
        self.assertIsNotNone(ver.data["tokens"])

    def test_non_college_email_requires_owner_approval(self):
        # Also confirm spoofed domains are NOT treated as college email.
        # Non-college signups must FIRST verify OTP before entering the owner approval queue.
        for bad_email in ("alum@gmail.com", "spoof@evilmnit.ac.in", "spoof@mnit.ac.in.evil.com"):
            res = self.client.post("/api/v1/auth/register/", {
                "email": bad_email,
                "password": "StrongPassword#2026",
                "display_name": "External Applicant",
                "department": "ME",
                "approval_note": "2019 alumnus",
            }, format="json")
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)
            self.assertFalse(res.data["is_college_email"])
            self.assertTrue(res.data["requires_email_otp"])
            self.assertTrue(res.data["requires_owner_approval"])
            self.assertIsNone(res.data["tokens"])
            # Must NOT appear in owner approval queue until OTP is verified
            self.assertEqual(User.objects.get(email=bad_email).account_status, User.AccountStatus.PENDING_EMAIL)

        # Verify OTP for all 3 non-college applicants -> moves them to pending_approval (still NO tokens!)
        for bad_email in ("alum@gmail.com", "spoof@evilmnit.ac.in", "spoof@mnit.ac.in.evil.com"):
            code = EmailVerificationCode.objects.filter(user__email=bad_email, used=False).latest("created_at").code
            ver = self.client.post("/api/v1/auth/verify-email/", {"email": bad_email, "code": code}, format="json")
            self.assertEqual(ver.status_code, status.HTTP_200_OK)
            self.assertTrue(ver.data["user"]["email_verified"])
            self.assertTrue(ver.data["requires_owner_approval"])
            self.assertIsNone(ver.data["tokens"])
            self.assertEqual(User.objects.get(email=bad_email).account_status, User.AccountStatus.PENDING_APPROVAL)

        # Wrong password must return 401 (don't leak approval status).
        wrong = self.client.post("/api/v1/auth/login/", {"email": "alum@gmail.com", "password": "WrongPassword!"}, format="json")
        self.assertEqual(wrong.status_code, status.HTTP_401_UNAUTHORIZED)

        # Correct password while pending must return 403.
        pending_login = self.client.post("/api/v1/auth/login/", {"email": "alum@gmail.com", "password": "StrongPassword#2026"}, format="json")
        self.assertEqual(pending_login.status_code, status.HTTP_403_FORBIDDEN)

        # Regular student and moderator CANNOT access owner-only approval queue.
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.get("/api/v1/admin/pending-users/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get("/api/v1/admin/overview/").status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=self.mod)
        self.assertEqual(self.client.get("/api/v1/admin/pending-users/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get("/api/v1/admin/overview/").status_code, status.HTTP_200_OK)

        # Owner approves alum@gmail.com and rejects spoof@evilmnit.ac.in.
        self.client.force_authenticate(user=self.owner)
        queue = self.client.get("/api/v1/admin/pending-users/")
        self.assertEqual(queue.status_code, status.HTTP_200_OK)
        self.assertEqual(len(queue.data["results"]), 3)

        alum = User.objects.get(email="alum@gmail.com")
        approve = self.client.post(f"/api/v1/admin/pending-users/{alum.id}/decision/", {"decision": "approve", "note": "Verified batch 2019"}, format="json")
        self.assertEqual(approve.status_code, status.HTTP_200_OK)
        self.assertEqual(approve.data["account_status"], User.AccountStatus.ACTIVE)

        spoof = User.objects.get(email="spoof@evilmnit.ac.in")
        reject = self.client.post(f"/api/v1/admin/pending-users/{spoof.id}/decision/", {"decision": "reject", "note": "Not verified"}, format="json")
        self.assertEqual(reject.status_code, status.HTTP_200_OK)
        self.assertEqual(reject.data["account_status"], User.AccountStatus.REJECTED)

        # Now alum can log in; rejected spoof still gets 403.
        self.client.force_authenticate(user=None)
        ok_login = self.client.post("/api/v1/auth/login/", {"email": "alum@gmail.com", "password": "StrongPassword#2026"}, format="json")
        self.assertEqual(ok_login.status_code, status.HTTP_200_OK)
        self.assertIn("access", ok_login.data)

        rej_login = self.client.post("/api/v1/auth/login/", {"email": "spoof@evilmnit.ac.in", "password": "StrongPassword#2026"}, format="json")
        self.assertEqual(rej_login.status_code, status.HTTP_403_FORBIDDEN)

    def test_google_auth_enforces_college_domain_and_config(self):
        # Without GOOGLE_OAUTH_CLIENT_IDS configured, returns 503 honestly.
        with override_settings(GOOGLE_OAUTH_CLIENT_IDS=[]):
            res = self.client.post("/api/v1/auth/google/", {"id_token": "fake"}, format="json")
            self.assertEqual(res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

        # College Google account gets instant access.
        with patch("apps.accounts.views.verify_google_id_token", return_value={
            "email": "google.student@mnit.ac.in", "name": "Priya Sharma", "picture": "", "hd": "mnit.ac.in",
        }):
            g_ok = self.client.post("/api/v1/auth/google/", {"id_token": "valid-college"}, format="json")
            self.assertEqual(g_ok.status_code, status.HTTP_201_CREATED)
            self.assertTrue(g_ok.data["is_college_email"])
            self.assertFalse(g_ok.data["requires_owner_approval"])
            self.assertIsNotNone(g_ok.data["tokens"])

        # Non-college Google account waits for owner approval.
        with patch("apps.accounts.views.verify_google_id_token", return_value={
            "email": "outside@gmail.com", "name": "Outside User", "picture": "", "hd": "",
        }):
            g_pending = self.client.post("/api/v1/auth/google/", {"id_token": "valid-ext", "approval_note": "Alumnus 2018"}, format="json")
            self.assertEqual(g_pending.status_code, status.HTTP_201_CREATED)
            self.assertTrue(g_pending.data["requires_owner_approval"])
            self.assertIsNone(g_pending.data["tokens"])

            g_retry = self.client.post("/api/v1/auth/google/", {"id_token": "valid-ext"}, format="json")
            self.assertEqual(g_retry.status_code, status.HTTP_403_FORBIDDEN)

    def test_resend_and_admin_email_otp_system(self):
        unverified = User.objects.create_user(
            email="unverified@mnit.ac.in", password="StrongPassword#2026",
            role=User.Role.STUDENT, email_verified=False,
        )
        Profile.objects.create(user=unverified, display_name="OTP Tester", department="CSE")

        # User can request a fresh 6-digit OTP email.
        r1 = self.client.post("/api/v1/auth/resend-otp/", {"email": "unverified@mnit.ac.in"}, format="json")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        first_otp = EmailVerificationCode.objects.filter(user=unverified, used=False).latest("created_at")
        self.assertEqual(len(first_otp.code), 6)
        self.assertTrue(first_otp.code.isdigit())
        self.assertIn(first_otp.code, mail.outbox[0].body)

        # Student and moderator CANNOT access owner OTP endpoints.
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.get("/api/v1/admin/otp/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post("/api/v1/admin/otp/send/", {"email": "unverified@mnit.ac.in"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=self.mod)
        self.assertEqual(self.client.get("/api/v1/admin/otp/").status_code, status.HTTP_403_FORBIDDEN)

        # Owner sends a fresh OTP (invalidates old one, never leaks plaintext code in JSON).
        self.client.force_authenticate(user=self.owner)
        sent = self.client.post("/api/v1/admin/otp/send/", {"email": "unverified@mnit.ac.in", "purpose": "verify_email"}, format="json")
        self.assertEqual(sent.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 2)
        new_otp = EmailVerificationCode.objects.filter(user=unverified, used=False).latest("created_at")
        self.assertNotIn(new_otp.code, str(sent.data))
        self.assertIn(new_otp.code, mail.outbox[1].body)

        # OTP overview lists metadata only (no secret code leaked).
        overview = self.client.get("/api/v1/admin/otp/")
        self.assertEqual(overview.status_code, status.HTTP_200_OK)
        self.assertNotIn(new_otp.code, str(overview.data))
        self.assertGreaterEqual(len(overview.data["recent_codes"]), 2)

        # Wrong OTP fails with 400; valid OTP verifies user and marks code used.
        bad = self.client.post("/api/v1/admin/otp/verify/", {"email": "unverified@mnit.ac.in", "code": "000000" if new_otp.code != "000000" else "111111"}, format="json")
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        ok = self.client.post("/api/v1/admin/otp/verify/", {"email": "unverified@mnit.ac.in", "code": new_otp.code}, format="json")
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        unverified.refresh_from_db()
        self.assertTrue(unverified.email_verified)

    @override_settings(
        GMAIL_CLIENT_ID="test-client-id",
        GMAIL_CLIENT_SECRET="test-client-secret",
        GMAIL_REFRESH_TOKEN="test-refresh-token",
        DEFAULT_FROM_EMAIL="owner@gmail.com",
    )
    def test_direct_gmail_api_otp_delivery(self):
        import io
        import json

        unverified = User.objects.create_user(
            email="gmailotp@mnit.ac.in", password="StrongPassword#2026",
            role=User.Role.STUDENT, email_verified=False,
        )
        Profile.objects.create(user=unverified, display_name="Gmail OTP User", department="CSE")

        calls = []

        class FakeResp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def fake_urlopen(req, timeout=10):
            calls.append(req.full_url)
            if "oauth2.googleapis.com/token" in req.full_url:
                return FakeResp(json.dumps({"access_token": "fake-access-token"}).encode("utf-8"))
            return FakeResp(json.dumps({"id": "msg-123"}).encode("utf-8"))

        self.client.force_authenticate(user=self.owner)
        with patch("apps.accounts.views.urlopen", side_effect=fake_urlopen):
            res = self.client.post("/api/v1/admin/otp/send/", {"email": "gmailotp@mnit.ac.in"}, format="json")

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["email_delivery"]["mode"], "gmail_api")
        self.assertTrue(res.data["email_delivery"]["configured"])
        self.assertEqual(len(calls), 2)
        self.assertIn("oauth2.googleapis.com/token", calls[0])
        self.assertIn("gmail.googleapis.com/gmail/v1/users/me/messages/send", calls[1])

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
