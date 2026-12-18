/**
 * Media Search Service (Trakt Movies/Shows, Google Books / Open Library, Jikan v4 Manga)
 *
 * Queries real keyless APIs for Books & Manga alongside Trakt public endpoints
 * for Movies & Shows, falling back gracefully to local catalog when offline.
 */

import { POSTER_MAP, TRAKT_CATALOG } from "../lib/trakt";
import { fetchTmdbMediaImages, getTmdbImageUrl } from "../lib/tmdb";
import { allMedia } from "../data/mockData";
import { isInvalidPoster, resolveMediaPoster } from "./posterHydration";
import { buildTraktRequest } from "./apiConfig";
import { TMDB_TIMEOUT_MS, fetchTmdbJson } from "./tmdbService";

const SOURCE_TIMEOUT_MS = 2500;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;
const searchQueryCache = new Map();

const TMDB_GENRE_MAP = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk",
  10768: "War & Politics",
};

function getCachedSearch(cacheKey) {
  const entry = searchQueryCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    searchQueryCache.delete(cacheKey);
    return null;
  }
  return entry.items;
}

function setCachedSearch(cacheKey, items) {
  if (!Array.isArray(items) || items.length === 0) return;
  if (searchQueryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchQueryCache.keys().next().value;
    if (oldestKey !== undefined) searchQueryCache.delete(oldestKey);
  }
  searchQueryCache.set(cacheKey, { items, timestamp: Date.now() });
}

/**
 * Fetch wrapper enforcing a strict per-source timeout while respecting an optional caller AbortSignal.
 */
async function fetchWithTimeout(url, options = {}, externalSignal = null, timeoutMs = SOURCE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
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
    mediaKey: `trakt:${mediaType}:${traktId || slug || media.title}`,
    media_key: `trakt:${mediaType}:${traktId || slug || media.title}`,
    media_type: mediaType === "show" ? "Shows" : "Movies",
    traktId,
    tmdbId,
    slug,
    title: media.title || "Untitled",
    year: media.year || null,
    mediaType,
    category: mediaType === "show" ? "Shows" : "Movies",
    poster: (slug && POSTER_MAP[slug]) || null,
    poster_url: (slug && POSTER_MAP[slug]) || null,
    genres: formatGenres(media.genres || []),
    overview: media.overview || "",
    rating: normalizedRating,
  };
}

function normalizeBookThumbnail(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  return rawUrl
    .replace(/^http:\/\//i, "https://")
    .replace(/([?&])zoom=1\b/g, "$1zoom=2");
}

function extractYearFromDate(dateStr) {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\d{4}/);
  if (!match) return null;
  const yr = parseInt(match[0], 10);
  return Number.isFinite(yr) ? yr : null;
}

/**
 * Search manga via Jikan v4 (MyAnimeList) public API.
 *
 * @param {string} query
 * @param {number} [limit=6]
 * @returns {Promise<MediaMatch[]>}
 */
export async function searchMangaJikan(query, limit = 6, signal = null) {
  const cleanQuery = (query || "").trim();
  if (!cleanQuery || signal?.aborted) return [];

  try {
    const url = `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(cleanQuery)}&limit=${limit}&sfw=true`;
    const response = await fetchWithTimeout(url, {}, signal);
    if (!response.ok) return [];
    const payload = await response.json();
    const list = Array.isArray(payload?.data) ? payload.data : [];

    return list.map((item) => {
      const malId = item.mal_id;
      const mediaKey = `manga:${malId}`;
      const posterUrl =
        item.images?.jpg?.large_image_url ||
        item.images?.jpg?.image_url ||
        item.images?.webp?.large_image_url ||
        null;
      const authors = Array.isArray(item.authors)
        ? item.authors.map((a) => a?.name).filter(Boolean)
        : [];
      const genres = [
        ...(Array.isArray(item.genres) ? item.genres : []),
        ...(Array.isArray(item.themes) ? item.themes : []),
        ...(Array.isArray(item.demographics) ? item.demographics : []),
      ]
        .map((g) => g?.name)
        .filter(Boolean)
        .slice(0, 4);
      const chapters =
        typeof item.chapters === "number" && Number.isFinite(item.chapters)
          ? item.chapters
          : 0;
      const volumes =
        typeof item.volumes === "number" && Number.isFinite(item.volumes)
          ? item.volumes
          : 0;
      const externalRating =
        typeof item.score === "number" && item.score > 0
          ? Number((item.score / 2).toFixed(1))
          : null;
      const year =
        item.published?.prop?.from?.year ||
        extractYearFromDate(item.published?.from) ||
        null;
      const synopsis = item.synopsis || "";

      return {
        id: mediaKey,
        media_key: mediaKey,
        mediaKey,
        media_type: "Manga",
        mediaType: "manga",
        category: "Manga",
        traktId: null,
        tmdbId: null,
        malId,
        slug: null,
        title: item.title_english || item.title || "Untitled",
        year,
        poster_url: posterUrl,
        poster: posterUrl,
        backdrop: posterUrl,
        genres,
        authors,
        author: authors.join(", "),
        progress_total: chapters,
        totalUnits: chapters,
        chapters,
        volumes,
        synopsis,
        overview: synopsis,
        externalRating,
        rating: externalRating,
      };
    });
  } catch {
    return [];
  }
}

async function searchBooksOpenLibrary(query, limit = 6, signal = null) {
  if (signal?.aborted) return [];
  try {
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}`;
    const response = await fetchWithTimeout(url, {}, signal);
    if (!response.ok) return [];
    const payload = await response.json();
    const docs = Array.isArray(payload?.docs) ? payload.docs : [];

    return docs.map((doc, index) => {
      const workKey = String(doc.key || "").replace(/^\/works\//, "") || doc.cover_edition_key || `ol-${index}`;
      const mediaKey = `book:${workKey}`;
      const posterUrl = doc.cover_i
        ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
        : null;
      const authors = Array.isArray(doc.author_name) ? doc.author_name.filter(Boolean) : [];
      const genres = Array.isArray(doc.subject) ? doc.subject.slice(0, 4) : [];
      const pageCount =
        typeof doc.number_of_pages_median === "number" && Number.isFinite(doc.number_of_pages_median)
          ? doc.number_of_pages_median
          : 0;
      const externalRating =
        typeof doc.ratings_average === "number" && doc.ratings_average > 0
          ? Number(Math.min(5, doc.ratings_average).toFixed(1))
          : null;
      const synopsis =
        typeof doc.first_sentence === "string"
          ? doc.first_sentence
          : Array.isArray(doc.first_sentence)
          ? doc.first_sentence[0] || ""
          : "";

      return {
        id: mediaKey,
        media_key: mediaKey,
        mediaKey,
        media_type: "Books",
        mediaType: "book",
        category: "Books",
        traktId: null,
        tmdbId: null,
        slug: null,
        title: doc.title || "Untitled",
        year: Number.isFinite(Number(doc.first_publish_year))
          ? Number(doc.first_publish_year)
          : null,
        poster_url: posterUrl,
        poster: posterUrl,
        backdrop: posterUrl,
        genres,
        authors,
        author: authors.join(", "),
        progress_total: pageCount,
        totalUnits: pageCount,
        pageCount,
        synopsis,
        overview: synopsis,
        externalRating,
        rating: externalRating,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Search books via Google Books API with Open Library fallback.
 *
 * @param {string} query
 * @param {number} [limit=6]
 * @returns {Promise<MediaMatch[]>}
 */
export async function searchBooks(query, limit = 6, signal = null) {
  const cleanQuery = (query || "").trim();
  if (!cleanQuery || signal?.aborted) return [];

  try {
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(cleanQuery)}&maxResults=${limit}`;
    const response = await fetchWithTimeout(url, {}, signal);
    if (response.ok) {
      const payload = await response.json();
      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (items.length > 0) {
        return items.map((vol) => {
          const info = vol.volumeInfo || {};
          const mediaKey = `book:${vol.id}`;
          const rawThumb =
            info.imageLinks?.extraLarge ||
            info.imageLinks?.large ||
            info.imageLinks?.medium ||
            info.imageLinks?.thumbnail ||
            info.imageLinks?.smallThumbnail ||
            null;
          const posterUrl = normalizeBookThumbnail(rawThumb);
          const authors = Array.isArray(info.authors) ? info.authors.filter(Boolean) : [];
          const genres = Array.isArray(info.categories)
            ? info.categories
                .flatMap((c) => String(c).split("/").map((s) => s.trim()))
                .filter(Boolean)
                .slice(0, 4)
            : [];
          const pageCount =
            typeof info.pageCount === "number" && Number.isFinite(info.pageCount)
              ? info.pageCount
              : 0;
          const externalRating =
            typeof info.averageRating === "number" && info.averageRating > 0
              ? Number(Math.min(5, info.averageRating).toFixed(1))
              : null;
          const synopsis = info.description || "";

          return {
            id: mediaKey,
            media_key: mediaKey,
            mediaKey,
            media_type: "Books",
            mediaType: "book",
            category: "Books",
            traktId: null,
            tmdbId: null,
            slug: null,
            title: info.title || "Untitled",
            year: extractYearFromDate(info.publishedDate),
            poster_url: posterUrl,
            poster: posterUrl,
            backdrop: posterUrl,
            genres,
            authors,
            author: authors.join(", "),
            progress_total: pageCount,
            totalUnits: pageCount,
            pageCount,
            synopsis,
            overview: synopsis,
            externalRating,
            rating: externalRating,
          };
        });
      }
    }
  } catch {
    // Fall back silently to Open Library
  }

  return searchBooksOpenLibrary(cleanQuery, limit, signal);
}

function normalizeSearchType(type) {
  const lower = String(type || "").toLowerCase().trim();
  if (lower === "movie" || lower === "movies") return "movie";
  if (lower === "show" || lower === "shows") return "show";
  if (lower === "book" || lower === "books") return "book";
  if (lower === "manga") return "manga";
  return null;
}

async function hydrateItemsSettled(items) {
  const settled = await Promise.allSettled(
    items.map(async (item) => {
      if (item.poster && !isInvalidPoster(item.poster)) return item;
      const resolved = await resolveMediaPoster(item);
      if (resolved?.poster) {
        return {
          ...item,
          poster: resolved.poster,
          poster_url: resolved.poster,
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
          return { ...item, poster: images.poster, poster_url: images.poster };
        }
      }
      return item;
    })
  );
  return settled.map((res, idx) => (res.status === "fulfilled" ? res.value : items[idx]));
}

async function searchTmdbMoviesAndShows(cleanQuery, type, signal = null) {
  if (signal?.aborted) return [];
  const path =
    type === "movie" ? "/search/movie" : type === "show" ? "/search/tv" : "/search/multi";

  try {
    const data = await fetchTmdbJson(
      path,
      { query: cleanQuery, include_adult: "false" },
      { signal, timeoutMs: TMDB_TIMEOUT_MS }
    );
    if (!data) return [];
    const results = Array.isArray(data?.results) ? data.results : [];
    return results
      .filter((r) => {
        if (type === "movie") return true;
        if (type === "show") return true;
        return r.media_type === "movie" || r.media_type === "tv";
      })
      .slice(0, 8)
      .map((r) => {
        const mediaType = type === "show" || r.media_type === "tv" ? "show" : "movie";
        const poster = r.poster_path ? getTmdbImageUrl(r.poster_path, "w500") : null;
        const backdrop = r.backdrop_path ? getTmdbImageUrl(r.backdrop_path, "w1280") : null;
        const year = extractYearFromDate(r.release_date || r.first_air_date);
        const rating =
          typeof r.vote_average === "number" && r.vote_average > 0
            ? Number((r.vote_average / 2).toFixed(1))
            : null;
        const title = r.title || r.name || "Untitled";
        return {
          id: `tmdb-${mediaType === "show" ? "s" : "m"}-${r.id}`,
          mediaKey: `tmdb:${mediaType}:${r.id}`,
          media_key: `tmdb:${mediaType}:${r.id}`,
          media_type: mediaType === "show" ? "Shows" : "Movies",
          traktId: null,
          tmdbId: r.id,
          originalLanguage: r.original_language || null,
          originCountries: r.origin_country || [],
          slug: null,
          title,
          year,
          mediaType,
          category: mediaType === "show" ? "Shows" : "Movies",
          poster,
          poster_url: poster,
          backdrop,
          genres: Array.isArray(r.genre_ids)
            ? r.genre_ids.map((gid) => TMDB_GENRE_MAP[gid]).filter(Boolean).slice(0, 3)
            : [],
          overview: r.overview || "",
          rating,
        };
      });
  } catch {
    return [];
  }
}

/**
 * Direct TMDB /search/multi first (fast ~200ms with posters), falling back to Trakt and local catalog.
 */
async function searchMoviesAndShows(cleanQuery, type, signal = null) {
  if (signal?.aborted) return [];

  const tmdbResults = await searchTmdbMoviesAndShows(cleanQuery, type, signal);
  if (tmdbResults.length > 0) return tmdbResults;
  if (signal?.aborted) return [];

  const searchType = type === "movie" || type === "show" ? type : "movie,show";
  const reqConfig = buildTraktRequest(`/search/${searchType}`, {
    query: cleanQuery,
    extended: "full",
    limit: 8,
  });

  if (reqConfig) {
    try {
      const response = await fetchWithTimeout(
        reqConfig.url,
        {
          method: "GET",
          headers: reqConfig.headers,
        },
        signal
      );

      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data) && data.length > 0) {
          const normalized = data.map(normalizeTraktResult);
          return hydrateItemsSettled(normalized);
        }
      }
    } catch {
      // Fall through to local catalog when offline or rate-limited
    }
  }

  if (signal?.aborted) return [];

  const localResults = searchLocalFallback(cleanQuery, type);
  return hydrateItemsSettled(localResults);
}

function scoreQueryRelevance(title, query) {
  const normQ = normalizeText(query);
  const rawQ = (query || "").trim().toLowerCase();
  const titleLower = (title || "").toLowerCase().trim();
  const normTitle = normalizeText(title);

  if (!titleLower) return 0;
  if (titleLower === rawQ || (normQ && normTitle === normQ)) return 100;
  if (titleLower.startsWith(rawQ) || (normQ && normTitle.startsWith(normQ))) return 80;

  if (normQ) {
    const qTokens = normQ.split(" ").filter(Boolean);
    const tTokens = normTitle.split(" ").filter(Boolean);
    if (
      qTokens.length > 0 &&
      qTokens.every((qt) => tTokens.some((tt) => tt === qt || tt.startsWith(qt)))
    ) {
      return 66 - Math.min(12, Math.max(0, tTokens.length - qTokens.length) * 2);
    }
  }

  if (titleLower.includes(rawQ) || (normQ && normTitle.includes(normQ))) return 52;
  return 20;
}

function sortByArtworkAndRelevance(items, query) {
  return [...items]
    .map((item, idx) => {
      const hasPoster = Boolean(item?.poster && !isInvalidPoster(item.poster));
      const rel = scoreQueryRelevance(item?.title, query);
      const artBonus = hasPoster ? 30 : -40;
      const ratingBonus =
        typeof item?.rating === "number" && item.rating > 0 ? Math.min(4, item.rating * 0.6) : 0;
      return { item, score: rel + artBonus + ratingBonus, idx };
    })
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.item);
}

function mergeRankedGlobalResults(query, lists) {
  const seen = new Set();
  const scored = [];

  lists.forEach((group, groupIdx) => {
    (Array.isArray(group) ? group : []).forEach((item, itemIdx) => {
      if (!item?.title) return;
      const dedupeKey = `${item.mediaType}:${item.title.toLowerCase().trim()}:${item.year || ""}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      const hasPoster = Boolean(item.poster && !isInvalidPoster(item.poster));
      const isBookOrManga = item.mediaType === "book" || item.mediaType === "manga";
      // Demote/drop coverless low-quality book & manga noise in global mixed search
      if (isBookOrManga && !hasPoster) return;

      let relevance = scoreQueryRelevance(item.title, query);

      if (hasPoster) {
        relevance += 26;
      } else {
        relevance -= 32;
      }

      // Prioritize exact / near-exact Movies & Shows with real artwork first
      if ((item.mediaType === "movie" || item.mediaType === "show") && hasPoster && relevance >= 70) {
        relevance += 14;
      }

      if (typeof item.rating === "number" && item.rating > 0) {
        relevance += Math.min(4, item.rating * 0.6);
      }

      // Slight interleave tie-breaker so covered Books & Manga still surface cleanly
      scored.push({
        item,
        relevance,
        interleave: itemIdx * 3 + groupIdx,
      });
    });
  });

  return scored
    .sort((a, b) => b.relevance - a.relevance || a.interleave - b.interleave)
    .map((entry) => entry.item);
}

/**
 * @typedef {Object} MediaMatch
 * @property {string} id
 * @property {string} [media_key]
 * @property {string} [media_type]
 * @property {number|null} traktId
 * @property {number|null} tmdbId
 * @property {string|null} slug
 * @property {string} title
 * @property {number|null} year
 * @property {'movie'|'show'|'book'|'manga'} mediaType
 * @property {'Movies'|'Shows'|'Books'|'Manga'} category
 * @property {string|null} poster
 * @property {string|null} [poster_url]
 * @property {string[]} genres
 * @property {string} [author]
 * @property {number} [progress_total]
 * @property {number} [volumes]
 * @property {string} overview
 * @property {string} [synopsis]
 * @property {number|null} rating
 * @property {number|null} [externalRating]
 */

/**
 * Search Movies/Shows (TMDB direct + Trakt fallback), Books (Google Books / Open Library), and Manga (Jikan v4).
 * Uses a 5-minute query cache and streams partial results progressively via `options.onUpdate`.
 *
 * @param {string} query
 * @param {'movie'|'show'|'book'|'manga'} [type]
 * @param {{ signal?: AbortSignal, onUpdate?: (results: MediaMatch[]) => void }} [options]
 * @returns {Promise<MediaMatch[]>}
 */
export async function searchMedia(query, type, options = {}) {
  const cleanQuery = (query || "").trim();
  const signal = options?.signal || null;
  const onUpdate = typeof options?.onUpdate === "function" ? options.onUpdate : null;
  if (!cleanQuery || signal?.aborted) return [];

  const normalizedType = normalizeSearchType(type);
  const cacheKey = `${normalizedType || "all"}:${cleanQuery.toLowerCase().replace(/\s+/g, " ")}`;
  const cached = getCachedSearch(cacheKey);
  if (cached) {
    onUpdate?.(cached);
    return cached;
  }

  if (normalizedType === "movie" || normalizedType === "show") {
    const items = sortByArtworkAndRelevance(
      await searchMoviesAndShows(cleanQuery, normalizedType, signal),
      cleanQuery
    );
    if (!signal?.aborted && items.length > 0) {
      setCachedSearch(cacheKey, items);
      onUpdate?.(items);
    }
    return items;
  }

  if (normalizedType === "book") {
    const books = await searchBooks(cleanQuery, 8, signal);
    const resolved = sortByArtworkAndRelevance(
      books.length > 0 ? books : searchLocalFallback(cleanQuery, "book"),
      cleanQuery
    ).slice(0, 8);
    if (!signal?.aborted && resolved.length > 0) {
      setCachedSearch(cacheKey, resolved);
      onUpdate?.(resolved);
    }
    return resolved;
  }

  if (normalizedType === "manga") {
    const manga = await searchMangaJikan(cleanQuery, 8, signal);
    const resolved = sortByArtworkAndRelevance(
      manga.length > 0 ? manga : searchLocalFallback(cleanQuery, "manga"),
      cleanQuery
    ).slice(0, 8);
    if (!signal?.aborted && resolved.length > 0) {
      setCachedSearch(cacheKey, resolved);
      onUpdate?.(resolved);
    }
    return resolved;
  }

  // Global search: stream TMDB (~200ms) first, then Books & Manga progressively as each resolves
  const buckets = [[], [], []];
  const emitMerged = () => {
    if (signal?.aborted) return [];
    const partial = mergeRankedGlobalResults(cleanQuery, buckets).slice(0, 14);
    if (partial.length > 0) {
      onUpdate?.(partial);
    }
    return partial;
  };

  const pMovies = searchMoviesAndShows(cleanQuery, null, signal)
    .then((items) => {
      if (Array.isArray(items) && items.length > 0) {
        buckets[0] = items;
        emitMerged();
      }
      return items;
    })
    .catch(() => []);

  const pBooks = searchBooks(cleanQuery, 4, signal)
    .then((items) => {
      if (Array.isArray(items) && items.length > 0) {
        buckets[1] = items;
        emitMerged();
      }
      return items;
    })
    .catch(() => []);

  const pManga = searchMangaJikan(cleanQuery, 4, signal)
    .then((items) => {
      if (Array.isArray(items) && items.length > 0) {
        buckets[2] = items;
        emitMerged();
      }
      return items;
    })
    .catch(() => []);

  await Promise.allSettled([pMovies, pBooks, pManga]);
  if (signal?.aborted) return [];

  const merged = mergeRankedGlobalResults(cleanQuery, buckets).slice(0, 14);
  if (merged.length > 0) {
    setCachedSearch(cacheKey, merged);
    return merged;
  }

  const fallback = searchLocalFallback(cleanQuery);
  if (fallback.length > 0) {
    setCachedSearch(cacheKey, fallback);
    onUpdate?.(fallback);
  }
  return fallback;
}

