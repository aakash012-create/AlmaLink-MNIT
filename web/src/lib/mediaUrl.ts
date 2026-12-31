/**
 * Lightweight media URL normalization & Cloudinary optimization helper.
 * - Automatically rewrites legacy https://alma-link-mnit.vercel.app/ URLs to
 *   the active https://linkup-mnit.vercel.app/ domain so old ads/reels/posts keep working.
 * - Applies free built-in Cloudinary f_auto,q_auto transforms when applicable.
 */

const CLOUDINARY_UPLOAD_RE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\/)(?!f_auto|q_auto|c_|w_|h_)(.+)$/;
const LEGACY_VERCEL_ORIGIN = "https://alma-link-mnit.vercel.app/";
const ACTIVE_VERCEL_ORIGIN = "https://linkup-mnit.vercel.app/";

export function normalizeMediaUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith(LEGACY_VERCEL_ORIGIN)) {
    return ACTIVE_VERCEL_ORIGIN + url.slice(LEGACY_VERCEL_ORIGIN.length);
  }
  return url;
}

export function optimizeImageUrl(url: string, maxWidth = 1080): string {
  const normalized = normalizeMediaUrl(url);
  if (!normalized) return normalized;
  const match = normalized.match(CLOUDINARY_UPLOAD_RE);
  if (!match || match[2] !== "image") return normalized;
  return `${match[1]}f_auto,q_auto,c_limit,w_${maxWidth}/${match[3]}`;
}

export function optimizeVideoUrl(url: string): string {
  const normalized = normalizeMediaUrl(url);
  if (!normalized) return normalized;
  const match = normalized.match(CLOUDINARY_UPLOAD_RE);
  if (!match || match[2] !== "video") return normalized;
  return `${match[1]}f_auto,q_auto/${match[3]}`;
}
