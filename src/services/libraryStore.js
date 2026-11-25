/**
 * Library Store Service (localStorage → Future Database API)
 *
 * Manages persisted user library items under localStorage key `35mm_library`.
 * Every CRUD method is async/Promise-returning so migrating to a real backend
 * database API requires changing only this module.
 */

import { allMedia } from "../data/mockData";
import { POSTER_MAP } from "../lib/trakt";
import { isInvalidPoster, resolveMediaPoster } from "./posterHydration";

/** @migration → `library_items` table (user_id FK + RLS) */
const STORAGE_KEY = "35mm_library";
const LIBRARY_UPDATED_EVENT = "35mm:library-updated";

function emitLibraryUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT));
  }
}

function readRawLibrary() {
  if (typeof window === "undefined") return [...allMedia];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      const seeded = allMedia.map((item) => ({ ...item }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    let updated = false;
    const synced = parsed.map((item) => {
      const base = allMedia.find(
        (m) =>
          m.id === item.id ||
          (m.title && item.title && m.title.toLowerCase() === item.title.toLowerCase())
      );
      if (base) {
        let changed = false;
        const newItem = { ...item };
        if (base.tmdbId && !newItem.tmdbId) {
          newItem.tmdbId = base.tmdbId;
          changed = true;
        }
        if (base.poster && (isInvalidPoster(newItem.poster) || !newItem.poster)) {
          newItem.poster = base.poster;
          changed = true;
        }
        if (base.backdrop && (!newItem.backdrop || isInvalidPoster(newItem.backdrop))) {
          newItem.backdrop = base.backdrop;
          changed = true;
        }
        if (changed) updated = true;
        return newItem;
      }
      if (item.slug && POSTER_MAP[item.slug] && isInvalidPoster(item.poster)) {
        updated = true;
        return { ...item, poster: POSTER_MAP[item.slug] };
      }
      return item;
    });

    if (updated) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
      } catch {
        // Ignore storage quota errors
      }
    }
    return synced;
  } catch {
    return [...allMedia];
  }
}

function writeRawLibrary(items) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    emitLibraryUpdated();
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function findMatchingIndex(library, candidate) {
  const candidateTitle = (candidate.title || "").trim().toLowerCase();
  const candidateCategory =
    candidate.category || (candidate.mediaType === "show" ? "Shows" : "Movies");

  return library.findIndex((existing) => {
    if (candidate.id && existing.id === candidate.id) return true;
    if (candidate.traktId && existing.traktId && existing.traktId === candidate.traktId) {
      return true;
    }
    if (candidate.slug && existing.slug && existing.slug === candidate.slug) {
      return true;
    }
    return (
      existing.title?.trim().toLowerCase() === candidateTitle &&
      existing.category === candidateCategory
    );
  });
}

function normalizeToLibraryItem(input, status) {
  const category =
    input.category || (input.mediaType === "show" ? "Shows" : "Movies");

  const resolvedRating =
    typeof input.rating === "number" && Number.isFinite(input.rating)
      ? input.rating
      : 4.5;

  return {
    id:
      input.id ||
      `lib-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    traktId: input.traktId ?? null,
    tmdbId: input.tmdbId ?? null,
    slug: input.slug ?? null,
    title: input.title,
    category,
    mediaType: input.mediaType || (category === "Shows" ? "show" : "movie"),
    year: input.year || new Date().getFullYear(),
    rating: resolvedRating,
    ratingDisplay: input.ratingDisplay || input.ratingRaw || null,
    status,
    season: input.season ?? null,
    genres: Array.isArray(input.genres) ? input.genres : [],
    poster: input.poster || "",
    description: input.description || input.overview || "",
    favorite: Boolean(input.favorite),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Subscribe to library changes across components.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeLibrary(listener) {
  if (typeof window === "undefined" || typeof listener !== "function") {
    return () => {};
  }
  const handler = () => listener();
  window.addEventListener(LIBRARY_UPDATED_EVENT, handler);
  return () => window.removeEventListener(LIBRARY_UPDATED_EVENT, handler);
}

let isHydrating = false;

/**
 * Asynchronously checks and hydrates real posters for any library items
 * missing valid art or carrying broken links. Saves back to localStorage once resolved.
 */
export async function hydrateLibraryPosters() {
  if (typeof window === "undefined" || isHydrating) return;
  isHydrating = true;

  try {
    const current = readRawLibrary();
    const needsHydration = current.filter((item) => isInvalidPoster(item.poster));

    if (needsHydration.length === 0) return;

    let hasUpdates = false;
    const updatedLibrary = [...current];

    await Promise.all(
      needsHydration.map(async (item) => {
        try {
          const resolved = await resolveMediaPoster(item);
          if (resolved?.poster) {
            const idx = updatedLibrary.findIndex((x) => x.id === item.id);
            if (idx !== -1) {
              updatedLibrary[idx] = {
                ...updatedLibrary[idx],
                poster: resolved.poster,
                backdrop: resolved.backdrop || updatedLibrary[idx].backdrop,
                tmdbId: resolved.tmdbId || updatedLibrary[idx].tmdbId,
              };
              hasUpdates = true;
            }
          }
        } catch {
          // Ignore individual resolution failure
        }
      })
    );

    if (hasUpdates) {
      writeRawLibrary(updatedLibrary);
    }
  } finally {
    isHydrating = false;
  }
}

/**
 * Fetch all items from the user's library.
 * @returns {Promise<Array>}
 */
export async function getLibrary() {
  // Fire background hydration for missing/placeholder posters
  hydrateLibraryPosters().catch(() => {});
  return readRawLibrary();
}

/**
 * Add or update items marked as watched ("Completed").
 * @param {Array} items
 * @returns {Promise<Array>}
 */
export async function addWatchedItems(items = []) {
  const library = readRawLibrary();
  const updated = [...library];

  for (const rawItem of items) {
    const idx = findMatchingIndex(updated, rawItem);
    const normalized = normalizeToLibraryItem(rawItem, "Completed");

    if (idx >= 0) {
      const existing = updated[idx];
      updated[idx] = {
        ...existing,
        ...normalized,
        id: existing.id,
        rating:
          typeof rawItem.rating === "number"
            ? rawItem.rating
            : existing.rating ?? normalized.rating,
        ratingDisplay:
          rawItem.ratingDisplay || rawItem.ratingRaw || existing.ratingDisplay || null,
        season: rawItem.season ?? existing.season ?? null,
        favorite: existing.favorite ?? false,
        status: "Completed",
      };
    } else {
      updated.unshift(normalized);
    }
  }

  writeRawLibrary(updated);
  return updated;
}

/**
 * Add or update items in the watchlist ("Planned").
 * @param {Array} items
 * @returns {Promise<Array>}
 */
export async function addWatchlistItems(items = []) {
  const library = readRawLibrary();
  const updated = [...library];

  for (const rawItem of items) {
    const idx = findMatchingIndex(updated, rawItem);
    const normalized = normalizeToLibraryItem(rawItem, "Planned");

    if (idx >= 0) {
      const existing = updated[idx];
      updated[idx] = {
        ...existing,
        ...normalized,
        id: existing.id,
        rating: existing.rating ?? normalized.rating,
        favorite: existing.favorite ?? false,
        status: "Planned",
      };
    } else {
      updated.unshift(normalized);
    }
  }

  writeRawLibrary(updated);
  return updated;
}

/**
 * Rate an existing library item by id.
 * Supports either a numeric rating (0-5 scale) or an object { rating, ratingDisplay, season }.
 * @param {string} id
 * @param {number|{rating: number, ratingDisplay?: string, season?: number|null}} ratingInput
 * @returns {Promise<Object|null>}
 */
export async function rateItem(id, ratingInput) {
  const library = readRawLibrary();
  const idx = library.findIndex(
    (item) => item.id === id || (item.traktId && String(item.traktId) === String(id))
  );

  if (idx < 0) return null;

  const isObj = typeof ratingInput === "object" && ratingInput !== null;
  const numericRating = isObj ? ratingInput.rating : ratingInput;
  const ratingDisplay = isObj ? ratingInput.ratingDisplay : undefined;
  const season = isObj ? ratingInput.season : undefined;

  const nextRating =
    typeof numericRating === "number" && Number.isFinite(numericRating)
      ? Number(Math.min(5, Math.max(0.5, numericRating)).toFixed(1))
      : library[idx].rating;

  const updatedItem = {
    ...library[idx],
    rating: nextRating,
    ...(ratingDisplay ? { ratingDisplay } : {}),
    ...(season !== undefined && season !== null ? { season } : {}),
    updatedAt: new Date().toISOString(),
  };

  const nextLibrary = [...library];
  nextLibrary[idx] = updatedItem;
  writeRawLibrary(nextLibrary);
  return updatedItem;
}

/**
 * Compute an N x N genre co-occurrence matrix dynamically from watched library items.
 * Outer Arcs: top 6-8 genres + "Other".
 * Inner Ribbons: pairs of genres appearing together on the same title.
 *
 * @param {Array} watchedItems - List of library items
 * @param {number} maxGenres - Max top genres to display before grouping into Other (default 7)
 * @returns {Object} { genres, matrix, totalTitles, genreStats, rawPairs }
 */
export function buildGenreChordMatrix(watchedItems = [], maxGenres = 7) {
  if (!Array.isArray(watchedItems) || watchedItems.length === 0) {
    return { genres: [], matrix: [], totalTitles: 0, genreStats: [], rawPairs: [] };
  }

  // Filter to watched items (status "Completed" or "Currently Watching" or all if unspecified)
  const items = watchedItems.filter((item) => {
    if (!item.status) return true;
    return (
      item.status === "Completed" ||
      item.status === "Currently Watching" ||
      item.status === "Currently Reading"
    );
  });

  const targetItems = items.length > 0 ? items : watchedItems;

  // Extract and normalize genres per title
  const titleGenres = targetItems.map((item) => {
    let raw = [];
    if (Array.isArray(item.genres)) {
      raw = item.genres;
    } else if (typeof item.genre === "string") {
      raw = item.genre.split("/");
    } else if (typeof item.genres === "string") {
      raw = item.genres.split("/");
    }

    const cleaned = Array.from(
      new Set(
        raw
          .map((g) => (typeof g === "string" ? g.replace(/[-_]/g, " ").trim() : ""))
          .filter(Boolean)
          .map((g) => g.charAt(0).toUpperCase() + g.slice(1))
      )
    );

    return {
      title: item.title,
      genres: cleaned,
    };
  });

  // Tally overall genre frequencies
  const freq = new Map();
  titleGenres.forEach(({ genres }) => {
    genres.forEach((g) => {
      freq.set(g, (freq.get(g) || 0) + 1);
    });
  });

  if (freq.size < 2) {
    return { genres: [], matrix: [], totalTitles: targetItems.length, genreStats: [], rawPairs: [] };
  }

  // Sort genres by frequency, pick top genres, bundle remainder into "Other"
  const sorted = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
  const topGenres = sorted.slice(0, maxGenres).map(([g]) => g);
  const remainingCount = sorted.slice(maxGenres).reduce((sum, [, count]) => sum + count, 0);

  const hasOther = remainingCount > 0;
  const genres = hasOther ? [...topGenres, "Other"] : topGenres;
  const N = genres.length;

  const genreToIdx = new Map();
  genres.forEach((g, idx) => genreToIdx.set(g, idx));
  const otherIdx = hasOther ? N - 1 : -1;

  // N x N co-occurrence matrix
  const matrix = Array.from({ length: N }, () => new Array(N).fill(0));
  const rawPairs = [];

  titleGenres.forEach(({ title, genres: itemGenres }) => {
    if (!itemGenres.length) return;

    // Map each item genre to matrix index
    const mappedIndices = Array.from(
      new Set(
        itemGenres
          .map((g) => (genreToIdx.has(g) ? genreToIdx.get(g) : otherIdx))
          .filter((idx) => idx >= 0)
      )
    );

    if (mappedIndices.length === 1) {
      // Self-loop for single-genre titles
      const idx = mappedIndices[0];
      matrix[idx][idx] += 1;
      rawPairs.push({
        source: idx,
        target: idx,
        sourceGenre: genres[idx],
        targetGenre: genres[idx],
        title,
      });
    } else {
      // Co-occurrences for multi-genre titles
      for (let i = 0; i < mappedIndices.length; i++) {
        for (let j = 0; j < mappedIndices.length; j++) {
          const a = mappedIndices[i];
          const b = mappedIndices[j];
          matrix[a][b] += 1;
          if (a <= b) {
            rawPairs.push({
              source: a,
              target: b,
              sourceGenre: genres[a],
              targetGenre: genres[b],
              title,
            });
          }
        }
      }
    }
  });

  // Calculate detailed stats per genre
  const genreStats = genres.map((genre, idx) => {
    const titlesForGenre = titleGenres.filter(({ genres: itemGenres }) => {
      const idxs = itemGenres.map((g) => (genreToIdx.has(g) ? genreToIdx.get(g) : otherIdx));
      return idxs.includes(idx);
    });

    const appearances = freq.get(genre) || (genre === "Other" ? remainingCount : 0);
    const coOccurrences = matrix[idx].reduce((sum, val, j) => (j !== idx ? sum + val : sum), 0);
    const selfCount = matrix[idx][idx];

    // Find top connected genres
    const topConnected = matrix[idx]
      .map((count, j) => ({ genre: genres[j], count }))
      .filter((c) => c.genre !== genre && c.count > 0)
      .sort((a, b) => b.count - a.count);

    return {
      genre,
      index: idx,
      titlesCount: titlesForGenre.length,
      appearances,
      coOccurrences,
      selfCount,
      percentage:
        targetItems.length > 0
          ? Math.round((titlesForGenre.length / targetItems.length) * 100)
          : 0,
      topConnected,
      titles: titlesForGenre.map((t) => t.title),
    };
  });

  return {
    genres,
    matrix,
    totalTitles: targetItems.length,
    genreStats,
    rawPairs,
  };
}

/** @migration → `watch_progress` table (user_id + media_id + progress) */
const CONTINUE_PROGRESS_KEY = "35mm_continue_progress";

/**
 * Get saved continue-watching progress overrides from localStorage.
 */
export function getContinueProgressOverrides() {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CONTINUE_PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Persist continue-watching progress override for an item.
 */
export function saveContinueProgressOverride(id, data) {
  if (typeof window === "undefined" || !data) return;
  try {
    const current = getContinueProgressOverrides();
    current[id] = { ...current[id], ...data };
    localStorage.setItem(CONTINUE_PROGRESS_KEY, JSON.stringify(current));
  } catch {}
}

/**
 * Helper to compute the next progress increment based on medium/category.
 */
export function incrementProgressHelper(item) {
  const str = item.progress || "";
  const cat = item.category;

  if (cat === "Books") {
    const m = str.match(/(p\.\s*)(\d+)\s*\/\s*(\d+)/i);
    if (m) {
      const cur = parseInt(m[2], 10);
      const total = parseInt(m[3], 10);
      const next = Math.min(total, cur + 10);
      const pct = Math.min(100, Math.round((next / total) * 100));
      return { progress: `p. ${next} / ${total}`, progressPct: pct };
    }
  }

  if (cat === "Manga") {
    const m = str.match(/(Ch\.\s*)(\d+)\s*\/\s*(\d+)/i);
    if (m) {
      const cur = parseInt(m[2], 10);
      const total = parseInt(m[3], 10);
      const next = Math.min(total, cur + 1);
      const pct = Math.min(100, Math.round((next / total) * 100));
      return { progress: `Ch. ${next} / ${total}`, progressPct: pct };
    }
  }

  // Shows or standard episode format
  const showMatch = str.match(/(S\d+:\s*E)(\d+)\s*\/\s*(\d+)/i);
  if (showMatch) {
    const cur = parseInt(showMatch[2], 10);
    const total = parseInt(showMatch[3], 10);
    const next = Math.min(total, cur + 1);
    const pct = Math.min(100, Math.round((next / total) * 100));
    return { progress: `${showMatch[1]}${next} / ${total}`, progressPct: pct };
  }

  // Generic fallback if format differs
  const curPct = item.progressPct ?? 50;
  const nextPct = Math.min(100, curPct + 10);
  return { progress: `${nextPct}% completed`, progressPct: nextPct };
}

/**
 * Default progress estimates for seeded in-progress items.
 */
const DEFAULT_PROGRESS_BY_ID = {
  s1: { progress: "S2: E6 / 9", progressPct: 66 },
  s2: { progress: "S1: E8 / 9", progressPct: 88 },
  s3: { progress: "S1: E8 / 9", progressPct: 88 },
  b1: { progress: "p. 312 / 496", progressPct: 62 },
  mg1: { progress: "Ch. 142 / 376", progressPct: 38 },
  s11: { progress: "S2: E4 / 10", progressPct: 40 },
  m4: { progress: null, progressPct: null },
};

/**
 * Fetch all active tracking items (status in-progress or queued in watchlist).
 * Excludes any completed or watched titles.
 */
export async function getActiveTrackingItems() {
  const library = readRawLibrary();
  const overrides = getContinueProgressOverrides();

  const isActiveStatus = (status) => {
    if (!status) return false;
    const s = String(status).toLowerCase().replace(/[\s_-]+/g, "");
    return (
      s === "currentlywatching" ||
      s === "currentlyreading" ||
      s === "inprogress" ||
      s === "watching" ||
      s === "reading" ||
      s === "planned" ||
      s === "watchlist" ||
      s === "queued"
    );
  };

  const isCompletedStatus = (status) => {
    if (!status) return false;
    const s = String(status).toLowerCase().replace(/[\s_-]+/g, "");
    return s === "completed" || s === "watched" || s === "finished" || s === "dropped";
  };

  const active = library.filter((item) => {
    if (isCompletedStatus(item.status)) return false;
    return isActiveStatus(item.status);
  });

  return active.map((item) => {
    const override = overrides[item.id] || {};
    const defaultMeta = DEFAULT_PROGRESS_BY_ID[item.id] || {};

    let progress =
      override.progress !== undefined
        ? override.progress
        : item.progress || defaultMeta.progress;
    let progressPct =
      override.progressPct !== undefined
        ? override.progressPct
        : item.progressPct ?? defaultMeta.progressPct;

    if (item.category === "Movies") {
      progress = null;
      progressPct = null;
    } else if (!progress) {
      if (item.category === "Shows") {
        progress = "S1: E1 / 10";
        progressPct = 10;
      } else if (item.category === "Books") {
        progress = "p. 10 / 300";
        progressPct = 3;
      } else if (item.category === "Manga") {
        progress = "Ch. 1 / 100";
        progressPct = 1;
      }
    }

    return {
      ...item,
      progress,
      progressPct: typeof progressPct === "number" ? progressPct : 0,
    };
  });
}

/**
 * Transition an item to "Completed" status in libraryStore.
 * Updates status, sets progressPct=100, and notifies listeners.
 */
export async function markItemComplete(id) {
  const library = readRawLibrary();
  const idx = library.findIndex((item) => item.id === id);

  if (idx < 0) return null;

  const previous = { ...library[idx] };
  const updatedItem = {
    ...previous,
    status: "Completed",
    progressPct: 100,
    updatedAt: new Date().toISOString(),
  };

  library[idx] = updatedItem;
  writeRawLibrary(library);
  saveContinueProgressOverride(id, { progressPct: 100, status: "Completed" });

  return { previous, updatedItem };
}

/**
 * Revert/undo completion of an item, restoring previous status & progress.
 */
export async function restoreItemStatus(id, previousStatus = "Currently Watching", previousProgress = null) {
  const library = readRawLibrary();
  const idx = library.findIndex((item) => item.id === id);

  if (idx < 0) return null;

  const restored = {
    ...library[idx],
    status: previousStatus,
    ...(previousProgress ? previousProgress : {}),
    updatedAt: new Date().toISOString(),
  };

  library[idx] = restored;
  writeRawLibrary(library);

  if (previousProgress) {
    saveContinueProgressOverride(id, previousProgress);
  }

  return restored;
}

/**
 * Update continue-watching progress for an item.
 * Recalculates unit + percentage, writes to library store and dispatches update.
 */
export async function updateItemProgress(id, patch = null) {
  const library = readRawLibrary();
  const idx = library.findIndex((item) => item.id === id);

  const calculated = patch || (idx >= 0 ? incrementProgressHelper(library[idx]) : null);
  if (!calculated) return null;

  saveContinueProgressOverride(id, calculated);

  if (idx >= 0) {
    library[idx] = {
      ...library[idx],
      ...calculated,
      updatedAt: new Date().toISOString(),
    };
    writeRawLibrary(library);
  } else {
    emitLibraryUpdated();
  }

  return calculated;
}

/**
 * Save or update any library item with full attributes (status, rating, progress, note, favorite).
 * Backend-ready: TODO: Replace with REST PUT/POST /api/library/:id
 */
export async function saveLibraryItem(item) {
  if (!item || !item.title) return null;
  const library = readRawLibrary();
  const updated = [...library];
  const idx = findMatchingIndex(updated, item);

  const status = item.status || "Planned";
  const normalized = normalizeToLibraryItem(item, status);

  let resultItem;
  if (idx >= 0) {
    const existing = updated[idx];
    resultItem = {
      ...existing,
      ...normalized,
      ...item,
      id: existing.id,
      status,
      updatedAt: new Date().toISOString(),
    };
    updated[idx] = resultItem;
  } else {
    resultItem = {
      ...normalized,
      ...item,
      status,
      updatedAt: new Date().toISOString(),
    };
    updated.unshift(resultItem);
  }

  writeRawLibrary(updated);

  if (item.progress !== undefined || item.progressPct !== undefined) {
    saveContinueProgressOverride(resultItem.id, {
      progress: item.progress,
      progressPct: item.progressPct,
      status,
    });
  }

  return resultItem;
}

/**
 * Remove an item from the user's library by ID or object match.
 * Backend-ready: TODO: Replace with REST DELETE /api/library/:id
 */
export async function removeLibraryItem(idOrCandidate) {
  const library = readRawLibrary();
  const targetId = typeof idOrCandidate === "object" ? idOrCandidate.id : idOrCandidate;
  const idx = typeof idOrCandidate === "object"
    ? findMatchingIndex(library, idOrCandidate)
    : library.findIndex((it) => it.id === targetId || (it.traktId && String(it.traktId) === String(targetId)));

  if (idx < 0) return false;
  const removed = library.splice(idx, 1)[0];
  writeRawLibrary(library);
  return removed;
}

/**
 * Find a specific item in the library by ID or match candidate.
 */
export async function getLibraryItem(idOrCandidate) {
  const library = readRawLibrary();
  if (!idOrCandidate) return null;
  if (typeof idOrCandidate === "object") {
    const idx = findMatchingIndex(library, idOrCandidate);
    return idx >= 0 ? library[idx] : null;
  }
  return (
    library.find(
      (it) => it.id === idOrCandidate || (it.traktId && String(it.traktId) === String(idOrCandidate))
    ) || null
  );
}

/**
 * Toggle favorite flag on an item in the library.
 */
export async function toggleFavoriteItem(id) {
  const library = readRawLibrary();
  const idx = library.findIndex((it) => it.id === id);
  if (idx < 0) return null;
  const nextFav = !library[idx].favorite;
  library[idx] = {
    ...library[idx],
    favorite: nextFav,
    updatedAt: new Date().toISOString(),
  };
  writeRawLibrary(library);
  return nextFav;
}

/**
 * Update personal review / note on an item.
 */
export async function updateItemNote(id, note) {
  const library = readRawLibrary();
  const idx = library.findIndex((it) => it.id === id);
  if (idx < 0) return null;
  library[idx] = {
    ...library[idx],
    note,
    review: note,
    updatedAt: new Date().toISOString(),
  };
  writeRawLibrary(library);
  return library[idx];
}




