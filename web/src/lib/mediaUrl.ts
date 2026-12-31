/**
 * Lightweight Cloudinary URL optimization helper (free built-in transforms).
 * Leaves non-Cloudinary or already-transformed URLs untouched.
 */

const CLOUDINARY_UPLOAD_RE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\/)(?!f_auto|q_auto|c_|w_|h_)(.+)$/;

export function optimizeImageUrl(url: string, maxWidth = 1080): string {
  if (!url) return url;
  const match = url.match(CLOUDINARY_UPLOAD_RE);
  if (!match || match[2] !== "image") return url;
  return `${match[1]}f_auto,q_auto,c_limit,w_${maxWidth}/${match[3]}`;
}

export function optimizeVideoUrl(url: string): string {
  if (!url) return url;
  const match = url.match(CLOUDINARY_UPLOAD_RE);
  if (!match || match[2] !== "video") return url;
  return `${match[1]}f_auto,q_auto/${match[3]}`;
}
