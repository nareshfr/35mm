/**
 * Library Store Service (Supabase `public.library_items` + localStorage Guest Mode)
 *
 * Manages persisted user library items:
 * - Real authenticated Supabase users: optimistic in-memory cache + async sync to `public.library_items`
 * - Guest demo users: persisted locally under `35mm_library` in `localStorage`
 */

import { tmdbIdOf } from "../utils/tasteComparison.js";
import { toDbStatus } from "../utils/mediaStatus";
import { allMedia } from "../data/mockData";
import { POSTER_MAP } from "../lib/trakt";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getSession } from "./authService";
import { isInvalidPoster, resolveMediaPoster } from "./posterHydration";
import { getTodayDateString, normalizeCompletedDate } from "../utils/completionDate";

/** @migration → `library_items` table (user_id FK + RLS) */
const STORAGE_KEY = "35mm_library";
const LIBRARY_UPDATED_EVENT = "35mm:library-updated";

function emitLibraryUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT));
  }
}

function emitToast(title, subtitle = "") {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("35mm:toast", {
        detail: { title, subtitle },
      })
    );
  }
}

// ---------------------------------------------------------------------------
// Auth & Supabase Cache Helpers
// ---------------------------------------------------------------------------

function getActiveUserId() {
  if (!isSupabaseConfigured) return null;
  const session = getSession();
  if (session?.user?.id && !session.user.isGuest) {
    return session.user.id;
  }
  return null;
}

const sbCache = {
  userId: null,
  items: null,
  promise: null,
};

function resetSupabaseCache() {
  sbCache.userId = null;
  sbCache.items = null;
  sbCache.promise = null;
}

if (typeof window !== "undefined") {
  const handleAuthSync = () => {
    const uid = getActiveUserId();
    if (sbCache.userId !== uid) {
      resetSupabaseCache();
      emitLibraryUpdated();
    }
  };
  window.addEventListener("35mm:auth-changed", handleAuthSync);
  window.addEventListener("35mm:logout", handleAuthSync);
}

// ---------------------------------------------------------------------------
// Key, Status & Row Mapping Helpers
// ---------------------------------------------------------------------------

export function normalizeMediaType(category, mediaType) {
  const raw = String(category || mediaType || "Movies").toLowerCase();
  if (raw.includes("show") || raw.includes("tv") || raw.includes("series")) return "Shows";
  if (raw.includes("book")) return "Books";
  if (raw.includes("manga")) return "Manga";
  return "Movies";
}

function slugifyTitle(title) {
  return String(title || "item")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function computeMediaKey(item) {
  const mediaType = normalizeMediaType(item?.category, item?.mediaType);
  if (item?.mediaKey) return String(item.mediaKey);
  const rawId = String(
    item?.id ||
      item?.traktId ||
      item?.tmdbId ||
      item?.slug ||
      slugifyTitle(item?.title)
  );
  if (rawId.startsWith(`${mediaType}:`)) return rawId;
  return `${mediaType}:${rawId}`;
}

function extractRawId(mediaKey, mediaType) {
  const prefix = `${mediaType}:`;
  if (typeof mediaKey === "string" && mediaKey.startsWith(prefix)) {
    return mediaKey.slice(prefix.length);
  }
  return String(mediaKey || "");
}

function toUiStatus(dbStatus, mediaType) {
  if (dbStatus === "Completed") return "Completed";
  if (dbStatus === "In Progress") {
    return mediaType === "Books" || mediaType === "Manga"
      ? "Currently Reading"
      : "Currently Watching";
  }
  return "Planned";
}

// ---------------------------------------------------------------------------
// Season-Aware TV Show JSONB Helpers
// ---------------------------------------------------------------------------

/**
 * Normalizes `watched_episodes` (JSONB object `{ "1": [1,2], "_seasons": { "1": 8 } }`
 * or legacy flat array `[1, 2, ...]`) into a deterministic per-season map.
 */
export function normalizeWatchedEpisodesMap(rawWatched, item = null) {
  const seasonsMeta = {};
  const episodesBySeason = {};

  if (item?.seasonEpisodeCounts && typeof item.seasonEpisodeCounts === "object") {
    Object.entries(item.seasonEpisodeCounts).forEach(([k, v]) => {
      const sNum = parseInt(k, 10);
      const count = parseInt(v, 10);
      if (sNum > 0 && count > 0) seasonsMeta[String(sNum)] = count;
    });
  }

  if (rawWatched && typeof rawWatched === "object" && !Array.isArray(rawWatched)) {
    if (rawWatched._seasons && typeof rawWatched._seasons === "object") {
      Object.entries(rawWatched._seasons).forEach(([k, v]) => {
        const sNum = parseInt(k, 10);
        const count = parseInt(v, 10);
        if (sNum > 0 && count > 0) {
          seasonsMeta[String(sNum)] = Math.max(seasonsMeta[String(sNum)] || 0, count);
        }
      });
    }
    Object.entries(rawWatched).forEach(([k, v]) => {
      if (k === "_seasons") return;
      const sNum = parseInt(k, 10);
      if (sNum > 0 && Array.isArray(v)) {
        const cleaned = Array.from(
          new Set(v.map((ep) => parseInt(ep, 10)).filter((ep) => Number.isFinite(ep) && ep > 0))
        ).sort((a, b) => a - b);
        episodesBySeason[String(sNum)] = cleaned;
      }
    });
  } else {
    // Legacy flat array `[1, 2, ...]` or progress string inference
    const str = typeof item?.progress === "string" ? item.progress : "";
    const showMatch = str.match(/S(\d+)\s*:\s*E(\d+)\s*\/\s*(\d+)/i);
    if (showMatch) {
      const sNum = parseInt(showMatch[1], 10);
      const epNum = parseInt(showMatch[2], 10);
      const totalInS = parseInt(showMatch[3], 10);
      if (totalInS > 0) seasonsMeta[String(sNum)] = totalInS;
      for (let prevS = 1; prevS < sNum; prevS++) {
        const prevCount = seasonsMeta[String(prevS)] || 9;
        seasonsMeta[String(prevS)] = prevCount;
        episodesBySeason[String(prevS)] = Array.from({ length: prevCount }, (_, i) => i + 1);
      }
      if (Array.isArray(rawWatched) && rawWatched.length > 0 && sNum === 1) {
        episodesBySeason["1"] = Array.from(
          new Set(rawWatched.map((ep) => parseInt(ep, 10)).filter((ep) => ep > 0))
        ).sort((a, b) => a - b);
      } else if (epNum > 0) {
        episodesBySeason[String(sNum)] = Array.from({ length: epNum }, (_, i) => i + 1);
      }
    } else if (Array.isArray(rawWatched) && rawWatched.length > 0) {
      episodesBySeason["1"] = Array.from(
        new Set(rawWatched.map((ep) => parseInt(ep, 10)).filter((ep) => ep > 0))
      ).sort((a, b) => a - b);
    }
  }

  return {
    ...episodesBySeason,
    _seasons: seasonsMeta,
  };
}

function inferTotalSeasonsCount(item, map) {
  let maxS = 1;
  Object.keys(map).forEach((k) => {
    if (k === "_seasons") return;
    const s = parseInt(k, 10);
    if (s > maxS) maxS = s;
  });
  Object.keys(map._seasons || {}).forEach((k) => {
    const s = parseInt(k, 10);
    if (s > maxS) maxS = s;
  });
  if (item?.totalSeasons && !isNaN(Number(item.totalSeasons))) {
    maxS = Math.max(maxS, Number(item.totalSeasons));
  }
  if (typeof item?.runtime === "string") {
    const match = item.runtime.match(/(\d+)\s*Season/i);
    if (match) maxS = Math.max(maxS, parseInt(match[1], 10));
  }
  return maxS;
}

/**
 * Computes season-aware TV Show progress from an item (`watchedEpisodes`, `progress`, etc.).
 * Returns `{ activeSeason, watchedInSeason, totalInSeason, completedSeasonsCount, totalSeasons, totalWatchedEps, totalEps, nextUpLabel, progressPct, seasons }`.
 */
export function getShowProgress(item) {
  if (!item) {
    return {
      activeSeason: 1,
      watchedInSeason: 0,
      totalInSeason: 8,
      completedSeasonsCount: 0,
      totalSeasons: 1,
      totalWatchedEps: 0,
      totalEps: 8,
      nextUpLabel: "S1 · E1",
      progressPct: 0,
      seasons: [{ seasonNumber: 1, watchedCount: 0, totalCount: 8, isCompleted: false, isPartial: false, watchedList: [] }],
    };
  }

  const map = normalizeWatchedEpisodesMap(item.watchedEpisodes ?? item.watched_episodes, item);
  const totalSeasons = inferTotalSeasonsCount(item, map);
  const isDbCompleted = toDbStatus(item.status) === "Completed";

  const seasons = [];
  let completedSeasonsCount = 0;
  let totalWatchedEps = 0;
  let totalEps = 0;

  for (let s = 1; s <= totalSeasons; s++) {
    const key = String(s);
    const rawList = Array.isArray(map[key]) ? map[key] : [];
    const maxEp = rawList.length > 0 ? rawList[rawList.length - 1] : 0;
    const knownTotal =
      map._seasons?.[key] ||
      (totalSeasons === 1 && typeof item.progressTotal === "number" && item.progressTotal > 0
        ? item.progressTotal
        : null) ||
      Math.max(maxEp, 8);
    const watchedList = isDbCompleted && rawList.length === 0
      ? Array.from({ length: knownTotal }, (_, i) => i + 1)
      : rawList;
    const watchedCount = watchedList.length;
    const isCompleted = knownTotal > 0 && watchedCount >= knownTotal;
    const isPartial = !isCompleted && watchedCount > 0;

    if (isCompleted) completedSeasonsCount += 1;
    totalWatchedEps += watchedCount;
    totalEps += knownTotal;

    seasons.push({
      seasonNumber: s,
      watchedCount,
      totalCount: knownTotal,
      isCompleted,
      isPartial,
      watchedList,
    });
  }

  // Pick first incomplete season (preferring an already-started season if any skipped earlier ones)
  const startedIncomplete = seasons.find((s) => !s.isCompleted && s.watchedCount > 0);
  const firstIncomplete = seasons.find((s) => !s.isCompleted);
  const activeObj = startedIncomplete || firstIncomplete || seasons[seasons.length - 1];

  const activeSeason = activeObj?.seasonNumber || 1;
  const watchedInSeason = activeObj?.watchedCount || 0;
  const totalInSeason = activeObj?.totalCount || 8;
  const activeSet = new Set(activeObj?.watchedList || []);

  let nextEp = totalInSeason;
  for (let e = 1; e <= totalInSeason; e++) {
    if (!activeSet.has(e)) {
      nextEp = e;
      break;
    }
  }

  const progressPct = isDbCompleted
    ? 100
    : totalEps > 0
    ? Math.min(100, Math.round((totalWatchedEps / totalEps) * 100))
    : 0;

  return {
    activeSeason,
    watchedInSeason,
    totalInSeason,
    completedSeasonsCount,
    totalSeasons,
    totalWatchedEps,
    totalEps,
    nextUpLabel: `S${activeSeason} · E${nextEp}`,
    progressPct,
    seasons,
  };
}

function parseProgressNumbers(item, mediaType) {
  if (mediaType === "Shows") {
    const rawWatched = item.watchedEpisodes ?? item.watched_episodes;
    const isStructuredObj =
      rawWatched && typeof rawWatched === "object" && !Array.isArray(rawWatched);

    if (isStructuredObj) {
      const normalized = normalizeWatchedEpisodesMap(rawWatched, item);
      const sp = getShowProgress({ ...item, watchedEpisodes: normalized });
      return {
        progress_current: sp.totalWatchedEps,
        progress_total: sp.totalEps,
        watched_episodes: normalized,
      };
    }
  }

  let cur =
    typeof item.progressCurrent === "number"
      ? item.progressCurrent
      : typeof item.currentEpisode === "number"
      ? item.currentEpisode
      : typeof item.currentPage === "number"
      ? item.currentPage
      : null;

  let total =
    typeof item.progressTotal === "number"
      ? item.progressTotal
      : typeof item.progress_total === "number"
      ? item.progress_total
      : typeof item.totalEpisodes === "number"
      ? item.totalEpisodes
      : typeof item.totalPages === "number"
      ? item.totalPages
      : typeof item.pageCount === "number"
      ? item.pageCount
      : typeof item.chapters === "number"
      ? item.chapters
      : typeof item.totalUnits === "number"
      ? item.totalUnits
      : null;

  const str = typeof item.progress === "string" ? item.progress : "";
  const match = str.match(/(\d+)\s*\/\s*(\d+)/);
  if (match) {
    if (cur === null) cur = parseInt(match[1], 10);
    if (total === null) total = parseInt(match[2], 10);
  }

  if (cur === null && typeof item.progressPct === "number" && total) {
    cur = Math.round((item.progressPct / 100) * total);
  }

  const dbStatus = toDbStatus(item.status);
  if (dbStatus === "Completed" && total && (cur === null || cur < total)) {
    cur = total;
  }

  if (mediaType === "Movies") {
    cur = dbStatus === "Completed" ? 1 : 0;
    total = 1;
  }

  let watchedEpisodes;
  if (mediaType === "Shows") {
    watchedEpisodes = normalizeWatchedEpisodesMap(
      item.watchedEpisodes ?? item.watched_episodes,
      item
    );
  } else {
    watchedEpisodes = Array.isArray(item.watchedEpisodes)
      ? item.watchedEpisodes
      : Array.isArray(item.watched_episodes)
      ? item.watched_episodes
      : [];
  }

  return {
    progress_current: Number.isFinite(cur) ? cur : 0,
    progress_total: Number.isFinite(total) ? total : null,
    watched_episodes: watchedEpisodes,
  };
}

function formatProgressDisplay(mediaType, dbStatus, cur, total, watchedEpisodes = null, base = null) {
  if (mediaType === "Movies") {
    return {
      progress: null,
      progressPct: dbStatus === "Completed" ? 100 : 0,
    };
  }
  if (mediaType === "Shows" && watchedEpisodes && typeof watchedEpisodes === "object" && !Array.isArray(watchedEpisodes)) {
    const sp = getShowProgress({
      status: dbStatus,
      watchedEpisodes,
      progressTotal: total,
      totalSeasons: base?.totalSeasons,
      runtime: base?.runtime,
    });
    return {
      progress: `S${sp.activeSeason}: E${sp.watchedInSeason} / ${sp.totalInSeason}`,
      progressPct: sp.progressPct,
    };
  }

  const safeTotal = total && total > 0 ? total : null;
  const safeCur = Number.isFinite(cur) ? cur : 0;
  const pct =
    dbStatus === "Completed"
      ? 100
      : safeTotal
      ? Math.min(100, Math.round((safeCur / safeTotal) * 100))
      : 0;

  let progress = null;
  if (safeTotal) {
    if (mediaType === "Shows") progress = `S1: E${safeCur} / ${safeTotal}`;
    else if (mediaType === "Books") progress = `p. ${safeCur} / ${safeTotal}`;
    else if (mediaType === "Manga") progress = `Ch. ${safeCur} / ${safeTotal}`;
  } else if (safeCur > 0) {
    if (mediaType === "Books") progress = `p. ${safeCur}`;
    else if (mediaType === "Manga") progress = `Ch. ${safeCur}`;
  }
  return { progress, progressPct: pct };
}

// Keep public catalog attributes separate from user ratings and notes.
function tasteMetadata(item) {
  return {
    tmdbId: tmdbIdOf(item) || null,
    originalLanguage: item.originalLanguage || item.original_language || null,
    originCountries: item.originCountries || item.origin_country || [],
    creators: item.creators?.length ? item.creators : item.authors || item.directors || [],
    keywords: item.keywords || [],
  };
}

function mapUiItemToDbRow(userId, item) {
  const media_type = normalizeMediaType(item.category, item.mediaType);
  const media_key = computeMediaKey({ ...item, category: media_type });
  const status = toDbStatus(item.status);
  const { progress_current, progress_total, watched_episodes } = parseProgressNumbers(
    item,
    media_type
  );

  const rating =
    typeof item.rating === "number" && Number.isFinite(item.rating) && item.rating > 0
      ? Number(Math.min(5, Math.max(0.5, item.rating)).toFixed(1))
      : null;

  const year =
    item.year !== undefined && item.year !== null && !isNaN(Number(item.year))
      ? Number(item.year)
      : null;

  const now = new Date().toISOString();
  let completed_at = null;
  let completed_precision = null;

  if (status === "Completed") {
    const rawCompleted =
      item.completedAt !== undefined ? item.completedAt : item.completed_at;
    if (rawCompleted !== null) {
      const targetDate = rawCompleted || getTodayDateString();
      const targetPrecision =
        item.completedPrecision || item.completed_precision || "day";
      const norm = normalizeCompletedDate(targetDate, targetPrecision);
      completed_at = norm.completedAt;
      completed_precision = norm.completedPrecision;
    }
  }

  return {
    user_id: userId,
    media_key,
    media_type,
    taste_metadata: tasteMetadata(item),
    title: item.title || "Untitled",
    year,
    poster_url: item.poster || item.poster_url || null,
    genres: Array.isArray(item.genres) ? item.genres : [],
    status,
    rating,
    progress_current,
    progress_total,
    watched_episodes,
    is_favourite: Boolean(item.favorite ?? item.is_favourite),
    note: item.note ?? item.review ?? "",
    completed_at,
    completed_precision,
    updated_at: now,
  };
}

export function mapDbRowToUiItem(row) {
  const mediaType = normalizeMediaType(row.media_type);
  const id = extractRawId(row.media_key, mediaType);

  // Enrich auxiliary metadata (tmdbId, slug, backdrop, description) if known in local catalog
  const base = allMedia.find(
    (m) =>
      m.category === mediaType && (m.id === id ||
      (m.title && row.title && m.title.toLowerCase() === row.title.toLowerCase() &&
        (!m.year || !row.year || Number(m.year) === Number(row.year))))
  );

  const cur = typeof row.progress_current === "number" ? row.progress_current : 0;
  const total = typeof row.progress_total === "number" ? row.progress_total : null;
  const watchedEpisodes =
    mediaType === "Shows"
      ? row.watched_episodes && typeof row.watched_episodes === "object"
        ? normalizeWatchedEpisodesMap(row.watched_episodes, {
            progressTotal: total,
            runtime: base?.runtime,
            totalSeasons: base?.totalSeasons,
          })
        : normalizeWatchedEpisodesMap(null, {
            progressCurrent: cur,
            progressTotal: total,
            progress: cur > 0 && total ? `S1: E${cur} / ${total}` : null,
          })
      : Array.isArray(row.watched_episodes)
      ? row.watched_episodes
      : [];

  const { progress, progressPct } = formatProgressDisplay(
    mediaType,
    row.status,
    cur,
    total,
    watchedEpisodes,
    base
  );

  const poster =
    row.poster_url && !isInvalidPoster(row.poster_url)
      ? row.poster_url
      : base?.poster || "";

  const normalizedDate = row.completed_at
    ? normalizeCompletedDate(row.completed_at, row.completed_precision || "day")
    : { completedAt: null, completedPrecision: null };

  return {
    id,
    mediaKey: row.media_key,
    traktId: base?.traktId ?? null,
    ...tasteMetadata(row.taste_metadata || {}),
    tmdbId: Number(tmdbIdOf(row) || row.taste_metadata?.tmdbId || base?.tmdbId) || null,
    slug: base?.slug ?? null,
    title: row.title,
    category: mediaType,
    mediaType:
      mediaType === "Shows"
        ? "show"
        : mediaType === "Books"
        ? "book"
        : mediaType === "Manga"
        ? "manga"
        : "movie",
    year: row.year ?? base?.year ?? null,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    status: toUiStatus(row.status, mediaType),
    season:
      mediaType === "Shows"
        ? getShowProgress({ status: row.status, watchedEpisodes, progressTotal: total }).activeSeason
        : null,
    genres: Array.isArray(row.genres) ? row.genres : base?.genres || [],
    authors: base?.authors || (base?.author ? [base.author] : []),
    author: Array.isArray(base?.authors) ? base.authors.join(", ") : base?.author || "",
    pageCount: mediaType === "Books" ? (total || base?.pageCount || 0) : null,
    chapters: mediaType === "Manga" ? (total || base?.chapters || 0) : null,
    volumes: mediaType === "Manga" ? (base?.volumes || 0) : null,
    poster,
    backdrop: base?.backdrop || poster || "",
    description: base?.description || "",
    progress,
    progressPct,
    progressCurrent: cur,
    progressTotal: total,
    watchedEpisodes,
    favorite: Boolean(row.is_favourite),
    note: row.note || "",
    review: row.note || "",
    completedAt: normalizedDate.completedAt,
    completedPrecision: normalizedDate.completedPrecision,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Supabase Fetch & Optimistic Sync Wrappers
// ---------------------------------------------------------------------------

async function fetchSupabaseLibrary(userId) {
  if (!userId || !supabase) return [];
  if (sbCache.userId === userId && Array.isArray(sbCache.items)) {
    return sbCache.items;
  }
  if (sbCache.userId === userId && sbCache.promise) {
    return sbCache.promise;
  }

  if (sbCache.userId !== userId) resetSupabaseCache();
  sbCache.userId = userId;
  const pending = (async () => {
    try {
      const { data, error } = await supabase
        .from("library_items")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });

      if (error) {
        console.error("[libraryStore] Supabase fetch error:", error);
        emitToast("Could not load cloud library", error.message || "Check connection");
        return null;
      }

      const mapped = (data || []).map(mapDbRowToUiItem);
      if (sbCache.promise === pending) sbCache.items = mapped;
      return mapped;
    } catch (err) {
      console.error("[libraryStore] Unexpected Supabase fetch error:", err);
      emitToast("Could not load cloud library", err?.message || "Unexpected error");
      return null;
    }
  })();
  sbCache.promise = pending;
  try {
    return await pending;
  } finally {
    if (sbCache.promise === pending) sbCache.promise = null;
  }
}

async function ensureSupabaseItems(userId) {
  if (sbCache.userId === userId && Array.isArray(sbCache.items)) {
    return sbCache.items;
  }
  return (await fetchSupabaseLibrary(userId)) || [];
}

let hasTasteMetadataColumn = true;
async function upsertLibraryRows(rows, select = false) {
  const save = batch => {
    const query = supabase.from("library_items").upsert(batch, { onConflict: "user_id,media_key" });
    return select ? query.select() : query;
  };
  const legacyRows = () => rows.map(({ taste_metadata: _metadata, ...row }) => row);
  if (!hasTasteMetadataColumn) return save(legacyRows());
  const result = await save(rows);
  if (result.error?.message?.includes("taste_metadata") && ["42703", "PGRST204"].includes(result.error.code)) {
    hasTasteMetadataColumn = false;
    return save(legacyRows());
  }
  return result;
}

function syncUpsertToSupabase(userId, itemsToUpsert) {
  if (!userId || !supabase || !itemsToUpsert?.length) return;
  const rows = itemsToUpsert.map((item) => mapUiItemToDbRow(userId, item));

  upsertLibraryRows(rows)
    .then(async ({ error }) => {
      if (error && (error.code === "42703" || String(error.message || "").includes("completed_precision"))) {
        const stripped = rows.map(({ completed_precision: _ignored, ...rest }) => rest);
        const { error: retryErr } = await upsertLibraryRows(stripped);
        if (retryErr) {
          console.error("[libraryStore] Supabase upsert error:", retryErr);
          emitToast("Sync error", retryErr.message || "Failed to save change to cloud");
        }
        return;
      }
      if (error) {
        console.error("[libraryStore] Supabase upsert error:", error);
        emitToast("Sync error", error.message || "Failed to save change to cloud");
      }
    })
    .catch((err) => {
      console.error("[libraryStore] Supabase upsert failed:", err);
      emitToast("Sync error", err?.message || "Failed to save change to cloud");
    });
}

function syncDeleteToSupabase(userId, mediaKey) {
  if (!userId || !supabase || !mediaKey) return;

  supabase
    .from("library_items")
    .delete()
    .eq("user_id", userId)
    .eq("media_key", mediaKey)
    .then(({ error }) => {
      if (error) {
        console.error("[libraryStore] Supabase delete error:", error);
        emitToast("Sync error", error.message || "Failed to remove item from cloud");
      }
    })
    .catch((err) => {
      console.error("[libraryStore] Supabase delete failed:", err);
      emitToast("Sync error", err?.message || "Failed to remove item from cloud");
    });
}

// ---------------------------------------------------------------------------
// LocalStorage Guest Helpers
// ---------------------------------------------------------------------------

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
  const candidateKey = candidate?.mediaKey || (candidate?.title ? computeMediaKey(candidate) : null);
  const candidateTitle = (candidate.title || "").trim().toLowerCase();
  const candidateCategory = normalizeMediaType(candidate.category, candidate.mediaType);

  return library.findIndex((existing) => {
    if (candidateKey && existing.mediaKey && existing.mediaKey === candidateKey) return true;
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
  const category = normalizeMediaType(input.category, input.mediaType);

  const resolvedRating =
    typeof input.rating === "number" && Number.isFinite(input.rating)
      ? input.rating
      : null;

  const id =
    input.id ||
    `lib-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const now = new Date().toISOString();
  const normDate =
    status === "Completed"
      ? input.completedAt === null
        ? { completedAt: null, completedPrecision: null }
        : normalizeCompletedDate(
            input.completedAt || getTodayDateString(),
            input.completedPrecision || "day"
          )
      : { completedAt: null, completedPrecision: null };

  return {
    id,
    mediaKey: computeMediaKey({ ...input, id, category }),
    traktId: input.traktId ?? null,
    ...tasteMetadata(input),
    tmdbId: input.tmdbId ?? null,
    slug: input.slug ?? null,
    title: input.title,
    category,
    mediaType: input.mediaType || (category === "Shows" ? "show" : "movie"),
    year: input.year || null,
    rating: resolvedRating,
    ratingDisplay: input.ratingDisplay || input.ratingRaw || null,
    status,
    season: input.season ?? null,
    genres: Array.isArray(input.genres) ? input.genres : [],
    poster: input.poster || "",
    backdrop: input.backdrop || "",
    description: input.description || input.overview || "",
    favorite: Boolean(input.favorite),
    completedAt: normDate.completedAt,
    completedPrecision: normDate.completedPrecision,
    updatedAt: now,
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
 * missing valid art or carrying broken links.
 */
export async function hydrateLibraryPosters() {
  if (typeof window === "undefined" || isHydrating) return;
  isHydrating = true;

  try {
    const uid = getActiveUserId();
    const current = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
    const needsHydration = current.filter((item) => isInvalidPoster(item.poster));

    if (needsHydration.length === 0) return;

    const changedItems = [];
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
              changedItems.push(updatedLibrary[idx]);
            }
          }
        } catch {
          // Ignore individual resolution failure
        }
      })
    );

    if (changedItems.length > 0) {
      if (uid) {
        sbCache.items = updatedLibrary;
        emitLibraryUpdated();
        syncUpsertToSupabase(uid, changedItems);
      } else {
        writeRawLibrary(updatedLibrary);
      }
    }
  } finally {
    isHydrating = false;
  }
}

/**
 * Fetch all items from the user's library.
 * @returns {Promise<Array>}
 */
export async function getLibrary({ requireLoaded = false } = {}) {
  const uid = getActiveUserId();
  if (uid) {
    const items = await fetchSupabaseLibrary(uid);
    if (items === null) {
      if (requireLoaded) throw new Error("Could not load cloud library");
      return [];
    }
    hydrateLibraryPosters().catch(() => {});
    return items;
  }
  hydrateLibraryPosters().catch(() => {});
  return readRawLibrary();
}

/**
 * Seed starter titles (`allMedia`) into `public.library_items` for quick testing/demoing.
 * Returns count of upserted items.
 */
export async function seedSampleLibrary() {
  const uid = getActiveUserId();
  if (!uid || !supabase) {
    const seeded = allMedia.map((item) => ({ ...item }));
    writeRawLibrary(seeded);
    return seeded.length;
  }

  const rows = allMedia.map((item) => mapUiItemToDbRow(uid, item));
  const { data, error } = await upsertLibraryRows(rows, true);

  if (error) {
    console.error("[libraryStore] Seed sample titles failed:", error);
    throw new Error(error.message || "Failed to seed sample titles.");
  }

  const mapped = (data || []).map(mapDbRowToUiItem);
  sbCache.userId = uid;
  sbCache.items = mapped;
  emitLibraryUpdated();
  return mapped.length;
}

/**
 * Add or update items marked as watched ("Completed").
 * @param {Array} items
 * @returns {Promise<Array>}
 */
export async function addWatchedItems(items = []) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const updated = [...library];
  const touched = [];
  const now = new Date().toISOString();

  for (const rawItem of items) {
    const idx = findMatchingIndex(updated, rawItem);
    const normalized = normalizeToLibraryItem(rawItem, "Completed");

    let saved;
    if (idx >= 0) {
      const existing = updated[idx];
      saved = {
        ...existing,
        ...normalized,
        id: existing.id,
        mediaKey: existing.mediaKey || normalized.mediaKey,
        rating:
          typeof rawItem.rating === "number"
            ? rawItem.rating
            : existing.rating ?? normalized.rating,
        ratingDisplay:
          rawItem.ratingDisplay || rawItem.ratingRaw || existing.ratingDisplay || null,
        season: rawItem.season ?? existing.season ?? null,
        favorite: existing.favorite ?? false,
        status: "Completed",
        completedAt:
          existing.completedAt !== undefined
            ? existing.completedAt
            : getTodayDateString(),
        completedPrecision:
          existing.completedPrecision !== undefined
            ? existing.completedPrecision
            : existing.completedAt === null
            ? null
            : "day",
        updatedAt: now,
      };
      updated[idx] = saved;
    } else {
      saved = normalized;
      updated.unshift(saved);
    }
    touched.push(saved);
  }

  if (uid) {
    sbCache.items = updated;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, touched);
  } else {
    writeRawLibrary(updated);
  }
  return updated;
}

/**
 * Add or update items in the watchlist ("Planned").
 * @param {Array} items
 * @returns {Promise<Array>}
 */
export async function addWatchlistItems(items = []) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const updated = [...library];
  const touched = [];

  for (const rawItem of items) {
    const idx = findMatchingIndex(updated, rawItem);
    const normalized = normalizeToLibraryItem({ ...rawItem, rating: null, favorite: false }, "Planned");

    let saved;
    if (idx >= 0) {
      const existing = updated[idx];
      saved = {
        ...existing,
        ...normalized,
        id: existing.id,
        mediaKey: existing.mediaKey || normalized.mediaKey,
        rating: existing.rating ?? normalized.rating,
        favorite: existing.favorite ?? false,
        status: "Planned",
      };
      updated[idx] = saved;
    } else {
      saved = normalized;
      updated.unshift(saved);
    }
    touched.push(saved);
  }

  if (uid) {
    sbCache.items = updated;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, touched);
  } else {
    writeRawLibrary(updated);
  }
  return updated;
}

/**
 * Rate an existing library item by id.
 * @param {string} id
 * @param {number|{rating: number, ratingDisplay?: string, season?: number|null}} ratingInput
 * @returns {Promise<Object|null>}
 */
export async function rateItem(id, ratingInput) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const idx = library.findIndex(
    (item) =>
      item.id === id ||
      item.mediaKey === id ||
      (item.traktId && String(item.traktId) === String(id))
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

  if (uid) {
    sbCache.items = nextLibrary;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [updatedItem]);
  } else {
    writeRawLibrary(nextLibrary);
  }
  return updatedItem;
}

function normalizeChordGenre(rawGenre) {
  if (typeof rawGenre !== "string") return "";
  const trimmed = rawGenre.replace(/_/g, " ").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ");
  if (lower === "science fiction" || lower === "sci fi" || lower === "scifi") {
    return "Sci-Fi";
  }
  const cleaned = trimmed.replace(/-/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Compute an N x N genre co-occurrence matrix dynamically from watched library items.
 */
export function buildGenreChordMatrix(watchedItems = [], maxGenres = 7) {
  if (!Array.isArray(watchedItems) || watchedItems.length === 0) {
    return { genres: [], matrix: [], totalTitles: 0, genreStats: [], rawPairs: [] };
  }

  const items = watchedItems.filter((item) => {
    if (!item.status) return true;
    return (
      item.status === "Completed" ||
      item.status === "Currently Watching" ||
      item.status === "Currently Reading"
    );
  });

  const targetItems = items.length > 0 ? items : watchedItems;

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
      new Set(raw.map(normalizeChordGenre).filter(Boolean))
    );

    return {
      title: item.title,
      genres: cleaned,
    };
  });

  const freq = new Map();
  titleGenres.forEach(({ genres }) => {
    genres.forEach((g) => {
      freq.set(g, (freq.get(g) || 0) + 1);
    });
  });

  if (freq.size < 2) {
    return { genres: [], matrix: [], totalTitles: targetItems.length, genreStats: [], rawPairs: [] };
  }

  const sorted = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
  const topGenres = sorted.slice(0, maxGenres).map(([g]) => g);
  const remainingCount = sorted.slice(maxGenres).reduce((sum, [, count]) => sum + count, 0);

  const hasOther = remainingCount > 0;
  const genres = hasOther ? [...topGenres, "Other"] : topGenres;
  const N = genres.length;

  const genreToIdx = new Map();
  genres.forEach((g, idx) => genreToIdx.set(g, idx));
  const otherIdx = hasOther ? N - 1 : -1;

  const matrix = Array.from({ length: N }, () => new Array(N).fill(0));
  const rawPairs = [];

  titleGenres.forEach(({ title, genres: itemGenres }) => {
    if (!itemGenres.length) return;

    const mappedIndices = Array.from(
      new Set(
        itemGenres
          .map((g) => (genreToIdx.has(g) ? genreToIdx.get(g) : otherIdx))
          .filter((idx) => idx >= 0)
      )
    );

    if (mappedIndices.length === 1) {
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

  const genreStats = genres.map((genre, idx) => {
    const titlesForGenre = titleGenres.filter(({ genres: itemGenres }) => {
      const idxs = itemGenres.map((g) => (genreToIdx.has(g) ? genreToIdx.get(g) : otherIdx));
      return idxs.includes(idx);
    });

    const appearances = freq.get(genre) || (genre === "Other" ? remainingCount : 0);
    const coOccurrences = matrix[idx].reduce((sum, val, j) => (j !== idx ? sum + val : sum), 0);
    const selfCount = matrix[idx][idx];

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

export function getContinueProgressOverrides() {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CONTINUE_PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveContinueProgressOverride(id, data) {
  if (typeof window === "undefined" || !data) return;
  try {
    const current = getContinueProgressOverrides();
    current[id] = { ...current[id], ...data };
    localStorage.setItem(CONTINUE_PROGRESS_KEY, JSON.stringify(current));
  } catch {}
}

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
      return {
        progress: `p. ${next} / ${total}`,
        progressPct: pct,
        progressCurrent: next,
        progressTotal: total,
      };
    }
  }

  if (cat === "Manga") {
    const m = str.match(/(Ch\.\s*)(\d+)\s*\/\s*(\d+)/i);
    if (m) {
      const cur = parseInt(m[2], 10);
      const total = parseInt(m[3], 10);
      const next = Math.min(total, cur + 1);
      const pct = Math.min(100, Math.round((next / total) * 100));
      return {
        progress: `Ch. ${next} / ${total}`,
        progressPct: pct,
        progressCurrent: next,
        progressTotal: total,
      };
    }
  }

  const showMatch = str.match(/(S\d+:\s*E)(\d+)\s*\/\s*(\d+)/i);
  if (showMatch) {
    const cur = parseInt(showMatch[2], 10);
    const total = parseInt(showMatch[3], 10);
    const next = Math.min(total, cur + 1);
    const pct = Math.min(100, Math.round((next / total) * 100));
    return {
      progress: `${showMatch[1]}${next} / ${total}`,
      progressPct: pct,
      progressCurrent: next,
      progressTotal: total,
      watchedEpisodes: Array.from({ length: next }, (_, i) => i + 1),
    };
  }

  const curPct = item.progressPct ?? 50;
  const nextPct = Math.min(100, curPct + 10);
  return {
    progress: `${nextPct}% completed`,
    progressPct: nextPct,
    progressCurrent: nextPct,
    progressTotal: 100,
  };
}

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
 */
export async function getActiveTrackingItems() {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const overrides = uid ? {} : getContinueProgressOverrides();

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

    if (item.category === "Shows") {
      const sp = getShowProgress(item);
      const hasExplicitMap =
        item.watchedEpisodes &&
        typeof item.watchedEpisodes === "object" &&
        !Array.isArray(item.watchedEpisodes) &&
        Object.keys(item.watchedEpisodes).some((k) => k !== "_seasons");

      const progress = hasExplicitMap
        ? `S${sp.activeSeason}: E${sp.watchedInSeason} / ${sp.totalInSeason}`
        : override.progress !== undefined
        ? override.progress
        : item.progress || defaultMeta.progress || `S${sp.activeSeason}: E${sp.watchedInSeason} / ${sp.totalInSeason}`;

      const progressPct = hasExplicitMap
        ? sp.progressPct
        : override.progressPct !== undefined
        ? override.progressPct
        : item.progressPct ?? defaultMeta.progressPct ?? sp.progressPct;

      return {
        ...item,
        season: sp.activeSeason,
        progress,
        progressPct: typeof progressPct === "number" ? progressPct : 0,
      };
    }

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
      if (item.category === "Books") {
        progress = "p. 0 / 300";
        progressPct = 0;
      } else if (item.category === "Manga") {
        progress = "Ch. 0 / 100";
        progressPct = 0;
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
 */
export async function markItemComplete(id) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const idx = library.findIndex((item) => item.id === id || item.mediaKey === id);

  if (idx < 0) return null;

  const now = new Date().toISOString();
  const previous = { ...library[idx] };
  const resolvedCompletedAt =
    previous.completedAt !== undefined
      ? previous.completedAt
      : getTodayDateString();
  const resolvedPrecision =
    resolvedCompletedAt === null
      ? null
      : previous.completedPrecision || "day";

  const updatedItem = {
    ...previous,
    status: "Completed",
    progressPct: 100,
    completedAt: resolvedCompletedAt,
    completedPrecision: resolvedPrecision,
    updatedAt: now,
  };

  const nextLibrary = [...library];
  nextLibrary[idx] = updatedItem;

  if (uid) {
    sbCache.items = nextLibrary;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [updatedItem]);
  } else {
    writeRawLibrary(nextLibrary);
    saveContinueProgressOverride(id, { progressPct: 100, status: "Completed" });
  }

  return { previous, updatedItem };
}

/**
 * Revert/undo completion of an item, restoring previous status & progress.
 */
export async function restoreItemStatus(id, previousStatus = "Currently Watching", previousProgress = null) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const idx = library.findIndex((item) => item.id === id || item.mediaKey === id);

  if (idx < 0) return null;

  const restored = {
    ...library[idx],
    status: previousStatus,
    ...(previousProgress ? previousProgress : {}),
    completedAt: previousStatus === "Completed" ? library[idx].completedAt : null,
    completedPrecision: previousStatus === "Completed" ? library[idx].completedPrecision || "day" : null,
    updatedAt: new Date().toISOString(),
  };

  const nextLibrary = [...library];
  nextLibrary[idx] = restored;

  if (uid) {
    sbCache.items = nextLibrary;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [restored]);
  } else {
    writeRawLibrary(nextLibrary);
    if (previousProgress) {
      saveContinueProgressOverride(id, previousProgress);
    }
  }

  return restored;
}

/**
 * Internal helper applying a mutator to a TV Show's `watchedEpisodes` map,
 * recomputing Smart Auto-Status, progress numbers, and syncing to Supabase / localStorage.
 */
async function mutateShowSeasons(mediaKeyOrItem, seasonNumber, totalEpisodesInSeason, mutator, meta = {}) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const nextLibrary = [...library];

  const isObj = typeof mediaKeyOrItem === "object" && mediaKeyOrItem !== null;
  const keyStr = isObj
    ? mediaKeyOrItem.mediaKey || mediaKeyOrItem.id
    : String(mediaKeyOrItem || "");

  let idx = isObj
    ? findMatchingIndex(nextLibrary, mediaKeyOrItem)
    : nextLibrary.findIndex(
        (it) =>
          it.mediaKey === keyStr ||
          it.id === keyStr ||
          (it.traktId && String(it.traktId) === keyStr)
      );

  let baseItem;
  if (idx >= 0) {
    baseItem = { ...nextLibrary[idx] };
  } else if (isObj && mediaKeyOrItem.title) {
    baseItem = normalizeToLibraryItem({ ...mediaKeyOrItem, category: "Shows" }, "Currently Watching");
  } else {
    return null;
  }

  const mergedCandidate = {
    ...baseItem,
    ...(meta.totalSeasons ? { totalSeasons: meta.totalSeasons } : {}),
    ...(meta.seasonEpisodeCounts
      ? {
          seasonEpisodeCounts: {
            ...(baseItem.seasonEpisodeCounts || {}),
            ...meta.seasonEpisodeCounts,
          },
        }
      : {}),
  };

  const sNum = Math.max(1, parseInt(seasonNumber, 10) || 1);
  const sKey = String(sNum);
  const map = normalizeWatchedEpisodesMap(baseItem.watchedEpisodes ?? baseItem.watched_episodes, mergedCandidate);

  const safeSeasonTotal =
    totalEpisodesInSeason && parseInt(totalEpisodesInSeason, 10) > 0
      ? parseInt(totalEpisodesInSeason, 10)
      : map._seasons?.[sKey] || 8;
  map._seasons[sKey] = safeSeasonTotal;

  if (meta.seasonEpisodeCounts && typeof meta.seasonEpisodeCounts === "object") {
    Object.entries(meta.seasonEpisodeCounts).forEach(([k, v]) => {
      const sn = parseInt(k, 10);
      const cnt = parseInt(v, 10);
      if (sn > 0 && cnt > 0) {
        map._seasons[String(sn)] = cnt;
      }
    });
  }

  const nextSeasonEps = mutator(Array.isArray(map[sKey]) ? [...map[sKey]] : [], safeSeasonTotal);
  map[sKey] = Array.from(new Set(nextSeasonEps.filter((n) => Number.isFinite(n) && n > 0))).sort(
    (a, b) => a - b
  );

  // Build next show item and compute Smart Auto-Status
  const candidateForProgress = {
    ...mergedCandidate,
    status: "Currently Watching",
    watchedEpisodes: map,
  };
  const sp = getShowProgress(candidateForProgress);

  const isAllDone =
    sp.totalWatchedEps > 0 &&
    sp.totalSeasons > 0 &&
    sp.completedSeasonsCount >= sp.totalSeasons &&
    sp.totalWatchedEps >= sp.totalEps;

  let nextStatus;
  let nextCompletedAt = null;
  let nextCompletedPrecision = null;

  if (isAllDone) {
    nextStatus = "Completed";
    nextCompletedAt = baseItem.completedAt || getTodayDateString();
    nextCompletedPrecision = baseItem.completedPrecision || "day";
  } else if (sp.totalWatchedEps > 0) {
    nextStatus = "Currently Watching";
  } else {
    nextStatus = "Planned";
  }

  const now = new Date().toISOString();
  const updatedItem = {
    ...mergedCandidate,
    category: "Shows",
    status: nextStatus,
    season: sp.activeSeason,
    watchedEpisodes: map,
    progressCurrent: sp.totalWatchedEps,
    progressTotal: sp.totalEps,
    progress: `S${sp.activeSeason}: E${sp.watchedInSeason} / ${sp.totalInSeason}`,
    progressPct: isAllDone ? 100 : sp.progressPct,
    completedAt: nextCompletedAt,
    completedPrecision: nextCompletedPrecision,
    updatedAt: now,
  };

  if (idx >= 0) {
    nextLibrary[idx] = updatedItem;
  } else {
    nextLibrary.unshift(updatedItem);
  }

  if (uid) {
    sbCache.items = nextLibrary;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [updatedItem]);
  } else {
    writeRawLibrary(nextLibrary);
    saveContinueProgressOverride(updatedItem.id, {
      progress: updatedItem.progress,
      progressPct: updatedItem.progressPct,
      status: updatedItem.status,
      watchedEpisodes: map,
    });
  }

  return {
    item: updatedItem,
    showProgress: sp,
    seasonCompleted: Boolean(map[sKey].length >= safeSeasonTotal),
    allCompleted: isAllDone,
  };
}

/**
 * Toggle watched state of an episode within a specific TV season.
 */
export async function toggleEpisodeWatched(
  mediaKey,
  seasonNumber,
  episodeNumber,
  totalEpisodesInSeason,
  meta = {}
) {
  const epNum = Math.max(1, parseInt(episodeNumber, 10) || 1);
  return mutateShowSeasons(
    mediaKey,
    seasonNumber,
    totalEpisodesInSeason,
    (currentList) =>
      currentList.includes(epNum)
        ? currentList.filter((n) => n !== epNum)
        : [...currentList, epNum],
    meta
  );
}

/**
 * Toggle full completion of an entire TV season (marks 1..N watched, or clears if already complete).
 */
export async function markSeasonCompleted(
  mediaKey,
  seasonNumber,
  totalEpisodesInSeason,
  meta = {}
) {
  return mutateShowSeasons(
    mediaKey,
    seasonNumber,
    totalEpisodesInSeason,
    (currentList, totalN) => {
      const isAlreadyComplete = totalN > 0 && currentList.length >= totalN;
      return isAlreadyComplete
        ? []
        : Array.from({ length: totalN }, (_, i) => i + 1);
    },
    meta
  );
}

/**
 * Update continue-watching progress for an item.
 * For TV Shows, delegates to `toggleEpisodeWatched` on the exact next unwatched episode.
 */
export async function updateItemProgress(id, patch = null) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const idx = library.findIndex((item) => item.id === id || item.mediaKey === id);

  const baseItem = idx >= 0 ? library[idx] : null;
  if (!patch && baseItem?.category === "Shows") {
    const sp = getShowProgress(baseItem);
    const activeSeasonObj = sp.seasons.find((s) => s.seasonNumber === sp.activeSeason);
    const watchedSet = new Set(activeSeasonObj?.watchedList || []);
    let nextEp = sp.totalInSeason;
    for (let e = 1; e <= sp.totalInSeason; e++) {
      if (!watchedSet.has(e)) {
        nextEp = e;
        break;
      }
    }
    const res = await toggleEpisodeWatched(
      baseItem,
      sp.activeSeason,
      nextEp,
      sp.totalInSeason
    );
    return res ? res.item : null;
  }

  let itemForCalc = baseItem;
  if (baseItem && !baseItem.progress) {
    if (baseItem.category === "Shows") itemForCalc = { ...baseItem, progress: "S1: E0 / 10" };
    else if (baseItem.category === "Books") itemForCalc = { ...baseItem, progress: "p. 0 / 300" };
    else if (baseItem.category === "Manga") itemForCalc = { ...baseItem, progress: "Ch. 0 / 100" };
  }

  const calculated = patch || (itemForCalc ? incrementProgressHelper(itemForCalc) : null);
  if (!calculated) return null;

  if (!uid) {
    saveContinueProgressOverride(id, calculated);
  }

  if (idx >= 0) {
    const nextLibrary = [...library];
    const updatedItem = {
      ...library[idx],
      ...calculated,
      updatedAt: new Date().toISOString(),
    };
    nextLibrary[idx] = updatedItem;

    if (uid) {
      sbCache.items = nextLibrary;
      emitLibraryUpdated();
      syncUpsertToSupabase(uid, [updatedItem]);
    } else {
      writeRawLibrary(nextLibrary);
    }
  } else {
    emitLibraryUpdated();
  }

  return calculated;
}

/**
 * Save or update any library item with full attributes (status, rating, progress, note, favorite).
 */
export async function saveLibraryItem(item) {
  if (!item || !item.title) return null;
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const updated = [...library];
  const idx = findMatchingIndex(updated, item);

  const status = item.status || "Planned";
  const normalized = normalizeToLibraryItem(item, status);
  const now = new Date().toISOString();

  let resultItem;
  if (idx >= 0) {
    const existing = updated[idx];
    let nextCompletedAt = null;
    let nextCompletedPrecision = null;

    if (status === "Completed") {
      if (item.completedAt !== undefined) {
        if (item.completedAt === null) {
          nextCompletedAt = null;
          nextCompletedPrecision = null;
        } else {
          const norm = normalizeCompletedDate(
            item.completedAt,
            item.completedPrecision || existing.completedPrecision || "day"
          );
          nextCompletedAt = norm.completedAt;
          nextCompletedPrecision = norm.completedPrecision;
        }
      } else if (existing.status === "Completed" && existing.completedAt !== undefined) {
        nextCompletedAt = existing.completedAt;
        nextCompletedPrecision = existing.completedAt === null ? null : existing.completedPrecision || "day";
      } else {
        nextCompletedAt = getTodayDateString();
        nextCompletedPrecision = "day";
      }
    }

    resultItem = {
      ...existing,
      ...normalized,
      ...item,
      id: existing.id,
      mediaKey: existing.mediaKey || normalized.mediaKey,
      status,
      completedAt: nextCompletedAt,
      completedPrecision: nextCompletedPrecision,
      updatedAt: now,
    };
    updated[idx] = resultItem;
  } else {
    let nextCompletedAt = null;
    let nextCompletedPrecision = null;
    if (status === "Completed") {
      if (item.completedAt === null) {
        nextCompletedAt = null;
        nextCompletedPrecision = null;
      } else {
        const norm = normalizeCompletedDate(
          item.completedAt || getTodayDateString(),
          item.completedPrecision || "day"
        );
        nextCompletedAt = norm.completedAt;
        nextCompletedPrecision = norm.completedPrecision;
      }
    }
    resultItem = {
      ...normalized,
      ...item,
      mediaKey: normalized.mediaKey,
      status,
      completedAt: nextCompletedAt,
      completedPrecision: nextCompletedPrecision,
      updatedAt: now,
    };
    updated.unshift(resultItem);
  }

  if (uid) {
    sbCache.items = updated;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [resultItem]);
  } else {
    writeRawLibrary(updated);
    if (item.progress !== undefined || item.progressPct !== undefined) {
      saveContinueProgressOverride(resultItem.id, {
        progress: item.progress,
        progressPct: item.progressPct,
        status,
      });
    }
  }

  return resultItem;
}

/**
 * Remove an item from the user's library by ID or object match.
 */
export async function removeLibraryItem(idOrCandidate) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const targetId = typeof idOrCandidate === "object" ? idOrCandidate.id : idOrCandidate;
  const idx =
    typeof idOrCandidate === "object"
      ? findMatchingIndex(library, idOrCandidate)
      : library.findIndex(
          (it) =>
            it.id === targetId ||
            it.mediaKey === targetId ||
            (it.traktId && String(it.traktId) === String(targetId))
        );

  if (idx < 0) return false;
  const updated = [...library];
  const removed = updated.splice(idx, 1)[0];

  if (uid) {
    sbCache.items = updated;
    emitLibraryUpdated();
    syncDeleteToSupabase(uid, computeMediaKey(removed));
  } else {
    writeRawLibrary(updated);
  }
  return removed;
}

/**
 * Find a specific item in the library by ID or match candidate.
 */
export async function getLibraryItem(idOrCandidate) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  if (!idOrCandidate) return null;
  if (typeof idOrCandidate === "object") {
    const idx = findMatchingIndex(library, idOrCandidate);
    return idx >= 0 ? library[idx] : null;
  }
  return (
    library.find(
      (it) =>
        it.id === idOrCandidate ||
        it.mediaKey === idOrCandidate ||
        (it.traktId && String(it.traktId) === String(idOrCandidate))
    ) || null
  );
}

/**
 * Toggle favorite flag on an item in the library.
 */
export async function toggleFavoriteItem(id) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const idx = library.findIndex((it) => it.id === id || it.mediaKey === id);
  if (idx < 0) return null;
  const nextFav = !library[idx].favorite;
  const updatedItem = {
    ...library[idx],
    favorite: nextFav,
    updatedAt: new Date().toISOString(),
  };
  const nextLibrary = [...library];
  nextLibrary[idx] = updatedItem;

  if (uid) {
    sbCache.items = nextLibrary;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [updatedItem]);
  } else {
    writeRawLibrary(nextLibrary);
  }
  return nextFav;
}

/**
 * Update personal review / note on an item.
 */
export async function updateItemNote(id, note) {
  const uid = getActiveUserId();
  const library = uid ? await ensureSupabaseItems(uid) : readRawLibrary();
  const idx = library.findIndex((it) => it.id === id || it.mediaKey === id);
  if (idx < 0) return null;
  const updatedItem = {
    ...library[idx],
    note,
    review: note,
    updatedAt: new Date().toISOString(),
  };
  const nextLibrary = [...library];
  nextLibrary[idx] = updatedItem;

  if (uid) {
    sbCache.items = nextLibrary;
    emitLibraryUpdated();
    syncUpsertToSupabase(uid, [updatedItem]);
  } else {
    writeRawLibrary(nextLibrary);
  }
  return updatedItem;
}
