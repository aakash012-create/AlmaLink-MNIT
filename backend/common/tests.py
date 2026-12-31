import io
import json
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import APIException

from common.storage import upload_media_with_overflow


class _FakeResp(io.BytesIO):
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def _http_error(code: int, message: str) -> HTTPError:
    return HTTPError(
        url="https://api.cloudinary.com/v1_1/demo/auto/upload",
        code=code,
        msg="err",
        hdrs=None,
        fp=io.BytesIO(message.encode("utf-8")),
    )


@override_settings(
    CLOUDINARY_CLOUD_NAME="demo",
    CLOUDINARY_API_KEY="ckey",
    CLOUDINARY_API_SECRET="csecret",
    R2_ACCOUNT_ID="acct123",
    R2_ACCESS_KEY_ID="r2key",
    R2_SECRET_ACCESS_KEY="r2secret",
    R2_BUCKET_NAME="almalink-media",
    R2_PUBLIC_BASE_URL="https://pub-demo.r2.dev/",
)
class TieredStorageOverflowTests(SimpleTestCase):
    def test_cloudinary_success_does_not_call_r2(self):
        upload = SimpleUploadedFile("clip.mp4", b"\x00\x00\x00\x18ftypmp42", content_type="video/mp4")
        called_urls = []

        def fake_urlopen(req, timeout=60):
            called_urls.append(req.full_url)
            return _FakeResp(
                json.dumps({"secure_url": "https://res.cloudinary.com/demo/video/upload/clip.mp4"}).encode("utf-8")
            )

        with patch("common.storage.urlopen", side_effect=fake_urlopen):
            url = upload_media_with_overflow(upload, folder="almalink_mnit/reels", resource_type="video")

        self.assertEqual(url, "https://res.cloudinary.com/demo/video/upload/clip.mp4")
        self.assertEqual(len(called_urls), 1)
        self.assertIn("api.cloudinary.com", called_urls[0])

    def test_cloudinary_403_429_503_and_quota_overflow_to_r2(self):
        scenarios = [
            _http_error(403, '{"error":{"message":"missing create permission"}}'),
            _http_error(429, '{"error":{"message":"rate limit exceeded"}}'),
            _http_error(503, "Service Unavailable"),
            _http_error(400, '{"error":{"message":"Storage quota exceeded for your plan"}}'),
            URLError("network down"),
        ]
        for failure in scenarios:
            with self.subTest(failure=str(failure)):
                upload = SimpleUploadedFile("My Campus Photo!.png", b"\x89PNG\r\n\x1a\n1234", content_type="image/png")
                requests_seen = []

                def fake_urlopen(req, timeout=60):
                    requests_seen.append(req)
                    if len(requests_seen) == 1:
                        raise failure
                    return _FakeResp(b"")

                with patch("common.storage.urlopen", side_effect=fake_urlopen):
                    url = upload_media_with_overflow(upload, folder="almalink_mnit/posts", resource_type="auto")

                self.assertEqual(len(requests_seen), 2)
                r2_req = requests_seen[1]
                self.assertEqual(r2_req.get_method(), "PUT")
                self.assertTrue(
                    r2_req.full_url.startswith("https://acct123.r2.cloudflarestorage.com/almalink-media/almalink_mnit/posts/")
                )
                self.assertTrue(r2_req.full_url.endswith(".png"))
                auth_header = r2_req.get_header("Authorization") or ""
                self.assertTrue(auth_header.startswith("AWS4-HMAC-SHA256 Credential=r2key/"))
                self.assertIn("/auto/s3/aws4_request", auth_header)
                self.assertIn("SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date", auth_header)
                self.assertIsNotNone(r2_req.get_header("X-amz-content-sha256"))
                self.assertIsNotNone(r2_req.get_header("X-amz-date"))
                self.assertEqual(r2_req.data, b"\x89PNG\r\n\x1a\n1234")
                self.assertTrue(url.startswith("https://pub-demo.r2.dev/almalink_mnit/posts/"))
                self.assertTrue(url.endswith(".png"))

    def test_cloudinary_non_overflow_400_does_not_call_r2(self):
        upload = SimpleUploadedFile("bad.png", b"corrupt", content_type="image/png")
        requests_seen = []

        def fake_urlopen(req, timeout=60):
            requests_seen.append(req)
            raise _http_error(400, '{"error":{"message":"Invalid image file"}}')

        with patch("common.storage.urlopen", side_effect=fake_urlopen):
            with self.assertRaises(APIException) as ctx:
                upload_media_with_overflow(upload, folder="almalink_mnit/posts", resource_type="auto")

        self.assertEqual(len(requests_seen), 1)
        self.assertIn("Invalid image file", str(ctx.exception))

    def test_both_providers_fail_reports_both_errors(self):
        upload = SimpleUploadedFile("doc.pdf", b"%PDF-1.4\n", content_type="application/pdf")
        calls = 0

        def fake_urlopen(req, timeout=60):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise _http_error(429, "cloudinary full")
            raise _http_error(507, "r2 full")

        with patch("common.storage.urlopen", side_effect=fake_urlopen):
            with self.assertRaises(APIException) as ctx:
                upload_media_with_overflow(upload, folder="almalink_mnit/chat", resource_type="raw")

        self.assertEqual(calls, 2)
        msg = str(ctx.exception)
        self.assertIn("Cloudinary upload failed", msg)
        self.assertIn("Cloudflare R2 upload failed", msg)

    @override_settings(CLOUDINARY_CLOUD_NAME="", CLOUDINARY_API_KEY="", CLOUDINARY_API_SECRET="")
    def test_r2_used_directly_when_cloudinary_unconfigured(self):
        upload = SimpleUploadedFile("notes.pdf", b"%PDF-1.4\n", content_type="application/pdf")
        with patch("common.storage.urlopen", return_value=_FakeResp(b"")) as mock_open:
            url = upload_media_with_overflow(upload, folder="almalink_mnit/chat", resource_type="raw")

        self.assertEqual(mock_open.call_count, 1)
        self.assertTrue(url.startswith("https://pub-demo.r2.dev/almalink_mnit/chat/"))
        self.assertTrue(url.endswith(".pdf"))

    @override_settings(
        CLOUDINARY_CLOUD_NAME="",
        CLOUDINARY_API_KEY="",
        CLOUDINARY_API_SECRET="",
        R2_ACCOUNT_ID="",
        R2_ACCESS_KEY_ID="",
        R2_SECRET_ACCESS_KEY="",
        R2_BUCKET_NAME="",
        R2_PUBLIC_BASE_URL="",
    )
    def test_returns_none_when_no_cloud_provider_configured(self):
        upload = SimpleUploadedFile("notes.pdf", b"%PDF-1.4\n", content_type="application/pdf")
        with patch("common.storage.urlopen") as mock_open:
            url = upload_media_with_overflow(upload, folder="almalink_mnit/chat", resource_type="raw")

        self.assertIsNone(url)
        mock_open.assert_not_called()


class CachingAndGzipTests(SimpleTestCase):
    def test_versioned_cache_key_bumps_cleanly(self):
        from django.conf import settings
        from django.core.cache import cache
        from django.test import RequestFactory
        from common.caching import bump_cache_version, make_query_cache_key

        self.assertIn("django.middleware.gzip.GZipMiddleware", settings.MIDDLEWARE)
        cache.clear()
        rf = RequestFactory()
        req = rf.get("/api/v1/ads/?placement=feed_inline")
        k1 = make_query_cache_key("ads", req)
        k2 = make_query_cache_key("ads", req)
        self.assertEqual(k1, k2)
        bump_cache_version("ads")
        k3 = make_query_cache_key("ads", req)
        self.assertNotEqual(k1, k3)
