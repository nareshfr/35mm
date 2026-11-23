/**
 * 35mm Media Poster Hydration Service
 *
 * Resolves real, high-resolution, CORS-safe poster artwork across:
 * - Movies & Shows (TMDB CDN https://image.tmdb.org/t/p/w500)
 * - Manga (AniList GraphQL CDN https://s4.anilist.co / Jikan)
 * - Books (Open Library Covers https://covers.openlibrary.org / Google Books)
 *
 * Automatically checks and updates persisted library items in localStorage so
 * posters load instantly without WebGL CORS blocks or grey fallback cards.
 */

import { POSTER_MAP } from "../lib/trakt";

const TMDB_API_KEY = (
  import.meta.env?.VITE_TMDB_API_KEY || "5fb6971b54730e6da0539039ae0d8c1d"
).trim();
const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";
const CACHE_STORAGE_KEY = "35mm_poster_cache_v2";

// Dead TMDB hashes known to return 404
const DEAD_TMDB_HASHES = new Set([
  "fqldf2t8ztc9aiwn397ml3bd415.jpg",
  "jtljtN4L6WcvyN0q4K8w9U1iG6m.jpg",
  "7jSWnnszT7Ur5BiWkyA19IiKjkm.jpg",
  "7udZXJg8z4AOP9z64nN2Q7UjJ9D.jpg",
  "uKvVjHNqB5VmOrdxqMisytaq9m.jpg",
  "cuV2O5cfmtG1HgR9BmN4GMUR32q.jpg",
  "52I54Z53hG1r86hWc3N0pT8Fv9k.jpg",
  "49WJfeN0moxb9IPfGn8AIqMGskD.jpg",
  "ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
  "fC2HDm5t0kHsf7YviVHajMTawBg.jpg",
  "fbKE87mojpIETWepSbDLi7BhOT6.jpg",
  "apbrbWs8M9lyOpJYU5WXrpFbk1Z.jpg",
]);

// Memory cache
const memoryCache = new Map();

function getStorageCache() {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setStorageCache(key, data) {
  if (typeof window === "undefined" || !key) return;
  try {
    const cache = getStorageCache();
    cache[key] = data;
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota
  }
}

/**
 * Checks if a given poster URL is missing, placeholder, or invalid
 */
export function isInvalidPoster(url) {
  if (!url || typeof url !== "string") return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.includes("unsplash.com/photo-1489599849927-2ee91cede3ba")) return true;
  if (trimmed.includes("photo-1451187580459-43490279c0fa")) return true;
  if (trimmed.includes("photo-1526374965328-7f61d4dc18c5")) return true;
  if (trimmed.includes("photo-1446776811953-b23d57bd21aa")) return true;
  if (trimmed.includes("photo-1578632767115-351597cf2477")) return true;
  if (trimmed.includes("photo-1563089145-599997674d42")) return true;
  if (trimmed.includes("photo-1509198397868-475647b2a1e5")) return true;

  for (const dead of DEAD_TMDB_HASHES) {
    if (trimmed.includes(dead)) return true;
  }
  return false;
}

/**
 * Resolves a real, verified, CORS-safe poster URL for a media item
 */
export async function resolveMediaPoster(item) {
  if (!item || !item.title) return null;

  const cat =
    item.category ||
    (item.mediaType === "show" || item.type === "tv" ? "Shows" : "Movies");
  const cacheKey = `${cat}:${item.slug || item.title}:${item.year || ""}`.toLowerCase();

  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey);
  }

  const storedCache = getStorageCache();
  if (storedCache[cacheKey]) {
    memoryCache.set(cacheKey, storedCache[cacheKey]);
    return storedCache[cacheKey];
  }

  // Check verified local POSTER_MAP first (instant)
  const candidateSlugs = [
    item.slug,
    item.title && item.year ? `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${item.year}` : null,
    item.title ? item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : null,
  ].filter(Boolean);

  for (const s of candidateSlugs) {
    if (POSTER_MAP[s] && !isInvalidPoster(POSTER_MAP[s])) {
      const res = { poster: POSTER_MAP[s] };
      memoryCache.set(cacheKey, res);
      setStorageCache(cacheKey, res);
      return res;
    }
  }

  // Also check if any key in POSTER_MAP matches title
  if (item.title) {
    const cleanTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "");
    for (const [mapKey, url] of Object.entries(POSTER_MAP)) {
      const cleanKey = mapKey.replace(/-\d{4}$/, "").replace(/[^a-z0-9]+/g, "");
      if (cleanKey === cleanTitle && !isInvalidPoster(url)) {
        const res = { poster: url };
        memoryCache.set(cacheKey, res);
        setStorageCache(cacheKey, res);
        return res;
      }
    }
  }

  // 1. Movies & Shows -> TMDB
  if (cat === "Movies" || cat === "Shows") {
    const isTv = cat === "Shows";
    const endpoint = isTv ? "tv" : "movie";

    // Try direct ID lookup if tmdbId is present
    if (item.tmdbId && TMDB_API_KEY) {
      try {
        const url = `${TMDB_BASE_URL}/${endpoint}/${item.tmdbId}?api_key=${TMDB_API_KEY}`;
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (data.poster_path) {
            const result = {
              poster: `${TMDB_IMAGE_BASE}/w342${data.poster_path}`,
              backdrop: data.backdrop_path ? `${TMDB_IMAGE_BASE}/w1280${data.backdrop_path}` : null,
              tmdbId: data.id,
            };
            memoryCache.set(cacheKey, result);
            setStorageCache(cacheKey, result);
            return result;
          }
        }
      } catch {
        // Fall through to title search
      }
    }

    // Search TMDB by title (+ optional year)
    if (TMDB_API_KEY) {
      try {
        const yearParam = item.year
          ? isTv
            ? `&first_air_date_year=${item.year}`
            : `&year=${item.year}`
          : "";
        const searchUrl = `${TMDB_BASE_URL}/search/${endpoint}?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
          item.title
        )}${yearParam}`;
        const res = await fetch(searchUrl);
        if (res.ok) {
          const data = await res.json();
          const hit =
            (data.results && data.results.find((r) => r.poster_path)) ||
            data.results?.[0];
          if (hit?.poster_path) {
            const result = {
              poster: `${TMDB_IMAGE_BASE}/w342${hit.poster_path}`,
              backdrop: hit.backdrop_path ? `${TMDB_IMAGE_BASE}/w1280${hit.backdrop_path}` : null,
              tmdbId: hit.id,
            };
            memoryCache.set(cacheKey, result);
            setStorageCache(cacheKey, result);
            return result;
          }
        }
      } catch {
        // Failed TMDB search
      }
    }
  }

  // 2. Books -> Open Library Covers / Google Books
  if (cat === "Books") {
    try {
      const openLibUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(
        item.title
      )}&limit=1`;
      const res = await fetch(openLibUrl);
      if (res.ok) {
        const data = await res.json();
        const doc = data.docs && data.docs[0];
        if (doc?.cover_i) {
          const result = {
            poster: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
            backdrop: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
          };
          memoryCache.set(cacheKey, result);
          setStorageCache(cacheKey, result);
          return result;
        }
        if (doc?.isbn?.[0]) {
          const result = {
            poster: `https://covers.openlibrary.org/b/isbn/${doc.isbn[0]}-L.jpg`,
            backdrop: `https://covers.openlibrary.org/b/isbn/${doc.isbn[0]}-L.jpg`,
          };
          memoryCache.set(cacheKey, result);
          setStorageCache(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to Google Books
    }

    try {
      const gBooksUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
        item.title
      )}&maxResults=1`;
      const res = await fetch(gBooksUrl);
      if (res.ok) {
        const data = await res.json();
        const links = data.items?.[0]?.volumeInfo?.imageLinks;
        const img = links?.extraLarge || links?.large || links?.medium || links?.thumbnail;
        if (img) {
          const secureImg = img.replace(/^http:/, "https:");
          const result = { poster: secureImg, backdrop: secureImg };
          memoryCache.set(cacheKey, result);
          setStorageCache(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Failed Google Books
    }
  }

  // 3. Manga -> AniList GraphQL / Jikan API
  if (cat === "Manga") {
    try {
      const query = `
        query ($search: String) {
          Media(search: $search, type: MANGA) {
            id
            coverImage { extraLarge large }
            bannerImage
          }
        }
      `;
      const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables: { search: item.title } }),
      });
      if (res.ok) {
        const data = await res.json();
        const media = data.data?.Media;
        const poster = media?.coverImage?.extraLarge || media?.coverImage?.large;
        if (poster) {
          const result = {
            poster,
            backdrop: media.bannerImage || poster,
          };
          memoryCache.set(cacheKey, result);
          setStorageCache(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to Jikan
    }

    try {
      const jikanUrl = `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(
        item.title
      )}&limit=1`;
      const res = await fetch(jikanUrl);
      if (res.ok) {
        const data = await res.json();
        const poster =
          data.data?.[0]?.images?.jpg?.large_image_url ||
          data.data?.[0]?.images?.jpg?.image_url;
        if (poster) {
          const result = { poster, backdrop: poster };
          memoryCache.set(cacheKey, result);
          setStorageCache(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Failed Jikan
    }
  }

  return null;
}
