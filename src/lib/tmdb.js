/**
 * TMDB API Client for 35mm
 * Powers dynamic poster & backdrop resolution using Trakt's ids.tmdb
 */

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

const TMDB_API_KEY = (import.meta.env?.VITE_TMDB_API_KEY || "").trim();

// In-memory cache for resolved TMDB paths: tmdbId -> { poster, backdrop }
const tmdbCache = new Map();

/**
 * Format relative image path to full TMDB CDN URL
 */
export function getTmdbImageUrl(path, size = "w500") {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path.startsWith("/") ? "" : "/"}${path}`;
}

/**
 * Fetch movie or show images from TMDB by numeric tmdbId
 */
export async function fetchTmdbMediaImages(tmdbId, type = "movie") {
  if (!tmdbId) return null;

  const isTv =
    type === "show" ||
    type === "tv" ||
    type === "Shows" ||
    type === "TV" ||
    type === "series";
  const endpoint = isTv ? "tv" : "movie";
  const key = `${endpoint}-${tmdbId}`;

  if (tmdbCache.has(key)) {
    return tmdbCache.get(key);
  }

  if (typeof window !== "undefined") {
    try {
      const stored = sessionStorage.getItem(`35mm-tmdb-${key}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        tmdbCache.set(key, parsed);
        return parsed;
      }
    } catch {
      // Ignore sessionStorage error
    }
  }

  if (!TMDB_API_KEY) {
    return null;
  }

  const url = `${TMDB_BASE_URL}/${endpoint}/${tmdbId}?api_key=${TMDB_API_KEY}`;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;

    const data = await res.json();
    const result = {
      poster: data.poster_path ? getTmdbImageUrl(data.poster_path, "w500") : null,
      backdrop: data.backdrop_path ? getTmdbImageUrl(data.backdrop_path, "w1280") : null,
    };

    tmdbCache.set(key, result);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem(`35mm-tmdb-${key}`, JSON.stringify(result));
      } catch {
        // Ignore quota
      }
    }

    return result;
  } catch (err) {
    console.warn(`[TMDB API] Failed to resolve images for ${key}:`, err.message);
    return null;
  }
}
