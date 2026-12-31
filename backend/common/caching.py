"""Lightweight versioned cache helpers (works identically on LocMemCache and Redis)."""

import hashlib
from django.core.cache import cache


def get_cache_version(namespace: str) -> int:
    ver = cache.get(f"cache_ver:{namespace}")
    if ver is None:
        cache.set(f"cache_ver:{namespace}", 1, timeout=None)
        return 1
    return int(ver)


def bump_cache_version(namespace: str) -> None:
    key = f"cache_ver:{namespace}"
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 2, timeout=None)


def make_query_cache_key(namespace: str, request, *, per_user: bool = False) -> str:
    ver = get_cache_version(namespace)
    raw_qs = request.META.get("QUERY_STRING", "")
    qs_hash = hashlib.sha1(raw_qs.encode("utf-8")).hexdigest()[:12]
    if per_user and getattr(request, "user", None) and request.user.is_authenticated:
        return f"resp:{namespace}:v{ver}:u{request.user.id}:{qs_hash}"
    return f"resp:{namespace}:v{ver}:pub:{qs_hash}"
