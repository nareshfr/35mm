/**
 * URL sanitization utilities for external links and image sources.
 *
 * Prevents XSS / dangerous URI schemes (javascript:, vbscript:, data:text/html, data:image/svg+xml).
 */

const SAFE_DATA_IMAGE_PREFIXES = [
  "data:image/jpeg;",
  "data:image/jpg;",
  "data:image/png;",
  "data:image/webp;",
  "data:image/gif;",
];

/**
 * Returns the image URL only if it uses https:, http:, a safe raster data:image/ URI,
 * or an app-relative path. Explicitly blocks SVG data URIs and script schemes.
 */
export function sanitizeImageUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();

  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    (trimmed.startsWith("/") && !trimmed.startsWith("//"))
  ) {
    return trimmed;
  }

  if (SAFE_DATA_IMAGE_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return trimmed;
  }

  return "";
}

/**
 * Returns an external href only if it uses http:// or https://.
 * Blocks javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeExternalHref(url) {
  if (!url || typeof url !== "string") return "#";
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("https://") || lower.startsWith("http://")) {
    return trimmed;
  }
  return "#";
}
