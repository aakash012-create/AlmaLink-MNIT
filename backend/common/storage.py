"""Tiered cloud media storage with automatic Cloudflare R2 overflow.

Upload order:
1. Cloudinary (Tier 1) when CLOUDINARY_* env vars are configured.
2. Cloudflare R2 (Tier 2 overflow) when Cloudinary is full, quota/rate-limited,
   returning auth/server errors, unreachable, OR unconfigured — using pure
   Python stdlib AWS SigV4 (zero extra dependencies or boto3 cold-start cost).
3. Returns None when neither cloud provider is configured so callers fall back
   to local disk storage in development.
"""

from datetime import datetime, timezone
import hashlib
import hmac
import json
import logging
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
import uuid

from django.conf import settings
from rest_framework.exceptions import APIException

logger = logging.getLogger(__name__)

_OVERFLOW_STATUS_CODES = {401, 402, 403, 420, 429}
_QUOTA_KEYWORDS = (
    "quota",
    "limit",
    "exceeded",
    "insufficient",
    "storage",
    "bandwidth",
    "credit",
    "capacity",
    "full",
    "plan",
    "suspended",
    "disabled",
    "rate",
)


class _ProviderUploadError(Exception):
    def __init__(self, provider: str, message: str, allow_overflow: bool = True):
        super().__init__(message)
        self.provider = provider
        self.message = message
        self.allow_overflow = allow_overflow


def cloudinary_configured() -> bool:
    return bool(
        (getattr(settings, "CLOUDINARY_CLOUD_NAME", "") or "").strip()
        and (getattr(settings, "CLOUDINARY_API_KEY", "") or "").strip()
        and (getattr(settings, "CLOUDINARY_API_SECRET", "") or "").strip()
    )


def r2_configured() -> bool:
    return bool(
        (getattr(settings, "R2_ACCOUNT_ID", "") or "").strip()
        and (getattr(settings, "R2_ACCESS_KEY_ID", "") or "").strip()
        and (getattr(settings, "R2_SECRET_ACCESS_KEY", "") or "").strip()
        and (getattr(settings, "R2_BUCKET_NAME", "") or "").strip()
        and (getattr(settings, "R2_PUBLIC_BASE_URL", "") or "").strip()
    )


def _should_overflow(status_code: int, err_body: str) -> bool:
    if status_code in _OVERFLOW_STATUS_CODES or status_code >= 500:
        return True
    lowered = (err_body or "").lower()
    return any(keyword in lowered for keyword in _QUOTA_KEYWORDS)


def _safe_extension(filename: str) -> str:
    ext = os.path.splitext(filename or "")[1].lower()
    if not ext:
        return ""
    cleaned = "." + re.sub(r"[^a-z0-9]", "", ext.lstrip("."))[:10]
    return cleaned if len(cleaned) > 1 else ""


def upload_to_cloudinary(upload, folder: str, resource_type: str = "auto") -> str:
    """Signed HTTPS multipart upload to Cloudinary."""
    cloud = settings.CLOUDINARY_CLOUD_NAME.strip()
    api_key = settings.CLOUDINARY_API_KEY.strip()
    api_secret = settings.CLOUDINARY_API_SECRET.strip()
    timestamp = str(int(time.time()))
    sig_payload = f"folder={folder}&timestamp={timestamp}{api_secret}"
    signature = hashlib.sha1(sig_payload.encode("utf-8")).hexdigest()

    boundary = "----AlmaLinkBoundary" + uuid.uuid4().hex
    parts: list[bytes] = []

    def add_field(name: str, value: str) -> None:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8")
        )

    add_field("api_key", api_key)
    add_field("timestamp", timestamp)
    add_field("folder", folder)
    add_field("signature", signature)

    filename = os.path.basename(upload.name or "media").replace('"', "")
    ctype = getattr(upload, "content_type", "") or "application/octet-stream"
    upload.seek(0)
    file_bytes = upload.read()
    parts.append(
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            f"Content-Type: {ctype}\r\n\r\n"
        ).encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    req = Request(
        f"https://api.cloudinary.com/v1_1/{cloud}/{resource_type}/upload",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")[:240]
        raise _ProviderUploadError(
            "Cloudinary",
            f"Cloudinary upload failed ({exc.code}): {err_body}",
            allow_overflow=_should_overflow(exc.code, err_body),
        ) from exc
    except (URLError, TimeoutError, ValueError) as exc:
        raise _ProviderUploadError(
            "Cloudinary",
            f"Cloudinary upload failed: {exc}",
            allow_overflow=True,
        ) from exc

    secure_url = data.get("secure_url")
    if not secure_url:
        raise _ProviderUploadError(
            "Cloudinary",
            "Cloudinary did not return a secure_url for the uploaded media.",
            allow_overflow=True,
        )
    return secure_url


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def upload_to_r2(upload, folder: str) -> str:
    """Pure stdlib AWS SigV4 (AWS4-HMAC-SHA256) PUT upload to Cloudflare R2."""
    account_id = settings.R2_ACCOUNT_ID.strip()
    access_key = settings.R2_ACCESS_KEY_ID.strip()
    secret_key = settings.R2_SECRET_ACCESS_KEY.strip()
    bucket = settings.R2_BUCKET_NAME.strip()
    public_base = settings.R2_PUBLIC_BASE_URL.strip().rstrip("/")

    region = "auto"
    service = "s3"
    host = f"{account_id}.r2.cloudflarestorage.com"

    clean_folder = folder.strip("/") or "almalink_mnit/uploads"
    safe_ext = _safe_extension(getattr(upload, "name", ""))
    object_key = f"{clean_folder}/{uuid.uuid4().hex}{safe_ext}"
    canonical_uri = "/" + quote(f"{bucket}/{object_key}", safe="/-_.~")

    upload.seek(0)
    file_bytes = upload.read()
    ctype = (getattr(upload, "content_type", "") or "application/octet-stream").strip()
    payload_hash = hashlib.sha256(file_bytes).hexdigest()

    now = datetime.now(timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")

    canonical_headers = (
        f"content-type:{ctype}\n"
        f"host:{host}\n"
        f"x-amz-content-sha256:{payload_hash}\n"
        f"x-amz-date:{amz_date}\n"
    )
    signed_headers = "content-type;host;x-amz-content-sha256;x-amz-date"
    canonical_request = "\n".join(
        ["PUT", canonical_uri, "", canonical_headers, signed_headers, payload_hash]
    )

    credential_scope = f"{date_stamp}/{region}/{service}/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )

    k_date = _hmac_sha256(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, service)
    k_signing = _hmac_sha256(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    authorization = (
        f"AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    req = Request(
        f"https://{host}{canonical_uri}",
        data=file_bytes,
        headers={
            "Content-Type": ctype,
            "Host": host,
            "Content-Length": str(len(file_bytes)),
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
            "Authorization": authorization,
        },
        method="PUT",
    )
    try:
        with urlopen(req, timeout=60) as resp:
            status_code = getattr(resp, "status", 200)
            if status_code >= 300:
                raise _ProviderUploadError("Cloudflare R2", f"Cloudflare R2 upload failed ({status_code})")
    except HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")[:240]
        raise _ProviderUploadError("Cloudflare R2", f"Cloudflare R2 upload failed ({exc.code}): {err_body}") from exc
    except (URLError, TimeoutError, ValueError) as exc:
        raise _ProviderUploadError("Cloudflare R2", f"Cloudflare R2 upload failed: {exc}") from exc

    return f"{public_base}/{object_key}"


def upload_media_with_overflow(upload, folder: str, resource_type: str = "auto") -> str | None:
    """Upload media using Cloudinary first, automatically overflowing to Cloudflare R2.

    Returns:
        Public HTTPS URL when uploaded to Cloudinary or R2.
        None when neither cloud provider is configured (caller falls back to local disk).

    Raises:
        APIException when configured provider(s) all fail.
    """
    has_cloudinary = cloudinary_configured()
    has_r2 = r2_configured()

    if not has_cloudinary and not has_r2:
        return None

    errors: list[str] = []

    if has_cloudinary:
        try:
            return upload_to_cloudinary(upload, folder=folder, resource_type=resource_type)
        except _ProviderUploadError as exc:
            errors.append(exc.message)
            if not exc.allow_overflow or not has_r2:
                raise APIException(exc.message) from exc
            logger.warning("Cloudinary failed (%s); overflowing upload to Cloudflare R2.", exc.message)

    if has_r2:
        try:
            return upload_to_r2(upload, folder=folder)
        except _ProviderUploadError as exc:
            errors.append(exc.message)
            raise APIException(" | ".join(errors)) from exc

    raise APIException(" | ".join(errors) or "No media storage provider succeeded.")
