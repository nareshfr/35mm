/**
 * Media Search Service (Trakt Public GET + Mock Fallback)
 *
 * Uses Trakt's public search endpoint when a public client ID is configured,
 * and gracefully falls back to a curated local catalog when offline,
 * unconfigured, or rate-limited.
 */

import { POSTER_MAP, TRAKT_CATALOG } from "../lib/trakt";
import { fetchTmdbMediaImages } from "../lib/tmdb";
import { allMedia } from "../data/mockData";
import { isInvalidPoster, resolveMediaPoster } from "./posterHydration";

const TRAKT_SEARCH_BASE = "https://api.trakt.tv/search";
const TRAKT_API_VERSION = "2";

// Public Trakt Client ID only (NEVER include client secret in frontend code)
const TRAKT_CLIENT_ID = import.meta.env?.VITE_TRAKT_CLIENT_ID || "";

function isUsableClientId(clientId) {
  if (!clientId) return false;
  const trimmed = clientId.trim();
  return (
    trimmed.length > 0 &&
    trimmed !== "your_trakt_client_id_here" &&
    trimmed !== "35mm-public-client-id"
  );
}

/**
 * Normalize strings for resilient local matching (handles e.g. "Dune 2" -> "Dune: Part Two")
 */
function normalizeText(text) {
  return (text || "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\bpart\s+ii\b/g, "part 2")
    .replace(/\bpart\s+two\b/g, "2")
    .replace(/\bii\b/g, "2")
    .replace(/\btwo\b/g, "2")
    .replace(/\bpart\s+iii\b/g, "part 3")
    .replace(/\bpart\s+three\b/g, "3")
    .replace(/\biii\b/g, "3")
    .replace(/\bthree\b/g, "3")
    .replace(/\bpart\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatGenres(genres = []) {
  return genres.map((g) =>
    String(g)
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

function buildFallbackCatalog() {
  const seen = new Set();
  const entries = [];

  const pushEntry = (entry) => {
    const key = `${entry.mediaType}:${(entry.title || "").toLowerCase()}:${entry.year || ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  for (const movie of TRAKT_CATALOG.movies) {
    pushEntry({
      id: `trakt-m-${movie.traktId || movie.slug}`,
      traktId: movie.traktId || null,
      tmdbId: movie.tmdbId || null,
      slug: movie.slug || null,
      title: movie.title,
      year: movie.year || null,
      mediaType: "movie",
      category: "Movies",
      poster: POSTER_MAP[movie.slug] || movie.poster || null,
      genres: formatGenres(movie.genres),
      overview: movie.overview || "",
      rating: movie.rating || null,
    });
  }

  for (const show of TRAKT_CATALOG.shows) {
    pushEntry({
      id: `trakt-s-${show.traktId || show.slug}`,
      traktId: show.traktId || null,
      tmdbId: show.tmdbId || null,
      slug: show.slug || null,
      title: show.title,
      year: show.year || null,
      mediaType: "show",
      category: "Shows",
      poster: POSTER_MAP[show.slug] || show.poster || null,
      genres: formatGenres(show.genres),
      overview: show.overview || "",
      rating: show.rating || null,
    });
  }

  for (const item of allMedia) {
    const mediaType =
      item.mediaType ||
      (item.category === "Shows"
        ? "show"
        : item.category === "Books"
        ? "book"
        : item.category === "Manga"
        ? "manga"
        : "movie");
    pushEntry({
      id: item.id,
      traktId: item.traktId || null,
      tmdbId: item.tmdbId || null,
      slug: item.slug || null,
      title: item.title,
      year: item.year || null,
      mediaType,
      category: item.category,
      poster: item.poster || POSTER_MAP[item.slug] || null,
      genres: item.genres || [],
      overview: item.description || "",
      rating: item.rating || null,
    });
  }

  return entries;
}

const FALLBACK_CATALOG = buildFallbackCatalog();

function searchLocalFallback(query, type) {
  const rawLower = query.trim().toLowerCase();
  const normalizedQuery = normalizeText(query);
  const queryTokens = normalizedQuery.split(" ").filter(Boolean);

  if (queryTokens.length === 0) return [];

  const pool = type
    ? FALLBACK_CATALOG.filter((item) => item.mediaType === type)
    : FALLBACK_CATALOG;

  const scored = pool
    .map((item) => {
      const titleLower = item.title.toLowerCase();
      const normTitle = normalizeText(item.title);
      const normSlug = normalizeText(item.slug || "");

      let score = 0;
      if (titleLower === rawLower || normTitle === normalizedQuery) {
        score = 100;
      } else if (titleLower.startsWith(rawLower) || normTitle.startsWith(normalizedQuery)) {
        score = 85;
      } else if (titleLower.includes(rawLower) || normTitle.includes(normalizedQuery)) {
        score = 70;
      } else {
        const titleTokens = normTitle.split(" ").filter(Boolean);
        const matchedCount = queryTokens.filter(
          (qt) =>
            titleTokens.some((tt) => tt === qt || tt.startsWith(qt)) ||
            normSlug.includes(qt)
        ).length;

        if (matchedCount === queryTokens.length) {
          score = 60 - Math.max(0, titleTokens.length - queryTokens.length) * 2;
        } else if (matchedCount > 0 && matchedCount >= Math.ceil(queryTokens.length * 0.6)) {
          score = 35 + matchedCount * 5;
        }
      }

      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || (b.item.year || 0) - (a.item.year || 0));

  return scored.slice(0, 8).map((entry) => entry.item);
}

function normalizeTraktResult(entry) {
  const mediaType = entry.type === "show" || entry.show ? "show" : "movie";
  const media = entry.show || entry.movie || entry;
  const slug = media.ids?.slug || null;
  const traktId = media.ids?.trakt || null;
  const tmdbId = media.ids?.tmdb || null;
  const rawRating = media.rating;
  const normalizedRating = rawRating
    ? Number((rawRating > 5 ? rawRating / 2 : rawRating).toFixed(1))
    : null;

  return {
    id: `trakt-${mediaType === "show" ? "s" : "m"}-${traktId || slug || media.title}`,
    traktId,
    tmdbId,
    slug,
    title: media.title || "Untitled",
    year: media.year || null,
    mediaType,
    category: mediaType === "show" ? "Shows" : "Movies",
    poster: (slug && POSTER_MAP[slug]) || null,
    genres: formatGenres(media.genres || []),
    overview: media.overview || "",
    rating: normalizedRating,
  };
}

/**
 * @typedef {Object} MediaMatch
 * @property {string} id
 * @property {number|null} traktId
 * @property {number|null} tmdbId
 * @property {string|null} slug
 * @property {string} title
 * @property {number|null} year
 * @property {'movie'|'show'} mediaType
 * @property {'Movies'|'Shows'} category
 * @property {string|null} poster
 * @property {string[]} genres
 * @property {string} overview
 * @property {number|null} rating
 */

/**
 * Search movies and/or TV shows via Trakt public GET API with local fallback.
 *
 * @param {string} query
 * @param {'movie'|'show'} [type]
 * @returns {Promise<MediaMatch[]>}
 */
export async function searchMedia(query, type) {
  const cleanQuery = (query || "").trim();
  if (!cleanQuery) return [];

  const searchType = type === "movie" || type === "show" ? type : "movie,show";

  if (isUsableClientId(TRAKT_CLIENT_ID)) {
    const url = new URL(`${TRAKT_SEARCH_BASE}/${searchType}`);
    url.searchParams.set("query", cleanQuery);
    url.searchParams.set("extended", "full");
    url.searchParams.set("limit", "8");

    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "trakt-api-version": TRAKT_API_VERSION,
          "trakt-api-key": TRAKT_CLIENT_ID,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data) && data.length > 0) {
          const normalized = data.map(normalizeTraktResult);
          const hydrated = await Promise.all(
            normalized.map(async (item) => {
              if (item.poster && !isInvalidPoster(item.poster)) return item;
              const resolved = await resolveMediaPoster(item);
              if (resolved?.poster) {
                return {
                  ...item,
                  poster: resolved.poster,
                  backdrop: resolved.backdrop || item.backdrop,
                  tmdbId: resolved.tmdbId || item.tmdbId,
                };
              }
              if (item.tmdbId) {
                const images = await fetchTmdbMediaImages(
                  item.tmdbId,
                  item.mediaType === "show" ? "tv" : "movie"
                );
                if (images?.poster) {
                  return { ...item, poster: images.poster };
                }
              }
              return item;
            })
          );
          return hydrated;
        }
      }
    } catch {
      // Fall back silently to local dataset when offline or rate-limited
    }
  }

  const localResults = searchLocalFallback(cleanQuery, type);
  return Promise.all(
    localResults.map(async (item) => {
      if (item.poster && !isInvalidPoster(item.poster)) return item;
      const resolved = await resolveMediaPoster(item);
      return resolved?.poster ? { ...item, poster: resolved.poster } : item;
    })
  );
}

