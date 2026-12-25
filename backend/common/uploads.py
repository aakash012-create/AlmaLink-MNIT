"""Upload allow-list validation and opaque storage key generation (Blueprint Page 11)."""
from pathlib import Path
import uuid

from django.conf import settings
from rest_framework.exceptions import ValidationError


def validate_and_make_storage_key(uploaded_file, prefix: str = "uploads") -> tuple[str, str, int]:
    """Validate file size, extension, and content type, returning (storage_key, content_type, size_bytes)."""
    size = getattr(uploaded_file, "size", 0) or 0
    if size <= 0 or size > settings.MAX_UPLOAD_SIZE_BYTES:
        raise ValidationError(f"File size must be between 1 byte and {settings.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB.")

    original_name = getattr(uploaded_file, "name", "") or ""
    ext = Path(original_name).suffix.lower()
    if ext not in settings.ALLOWED_UPLOAD_EXTENSIONS:
        raise ValidationError(f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(settings.ALLOWED_UPLOAD_EXTENSIONS))}.")

    content_type = getattr(uploaded_file, "content_type", "") or ""
    if content_type not in settings.ALLOWED_UPLOAD_CONTENT_TYPES:
        raise ValidationError(f"Unsupported content type '{content_type}'.")

    # Never expose original filenames or private filesystem paths.
    storage_key = f"{prefix.strip('/')}/{uuid.uuid4().hex}{ext}"
    return storage_key, content_type, size
