/**
 * Canonical Taste Match Service — Single Source of Truth across 35mm
 *
 * Guarantees identical match % across Home, Friends, Profile, Search, and Taste Fusion,
 * caches Python `/api/fusion` scores cleanly, and never fabricates 75% / 50% fallbacks.
 */

import { getSession } from "./authService.js";

const TASTE_MATCH_EVENT = "35mm:taste-match-updated";

const GENRE_MAP = {
  "science fiction": "Sci-Fi",
  "sci-fi": "Sci-Fi",
  "sci fi": "Sci-Fi",
  "scifi": "Sci-Fi",
  "hard sci-fi": "Hard Sci-Fi",
  "hard science fiction": "Hard Sci-Fi",
  "psychological thriller": "Psychological Thriller",
  "thriller": "Thriller",
  "mystery": "Mystery",
  "crime": "Crime",
  "cyberpunk": "Cyberpunk",
  "dark fantasy": "Dark Fantasy",
  "fantasy": "Fantasy",
  "dystopian": "Dystopian",
  "drama": "Drama",
  "historical drama": "Historical Drama",
  "historical": "Historical Drama",
  "action": "Action",
  "adventure": "Adventure",
  "animation": "Animation",
  "anime": "Animation",
  "biography": "Biography",
  "neo-noir": "Neo-Noir",
  "speculative fiction": "Speculative Fiction",
  "cosmic horror": "Cosmic Horror",
};

const FORMATS = ["Movies", "Shows", "Books", "Manga"];

const canonicalMatchCache = new Map();
const latestMatchByPair = new Map();
const matchListeners = new Set();

export function normalizeGenre(g) {
  if (!g) return "";
  const lower = String(g).trim().toLowerCase();
  if (!lower) return "";
  return GENRE_MAP[lower] || String(g).trim().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getTasteMatchViewerId() {
  const session = getSession();
  return session?.user?.id && !session?.user?.isGuest ? session.user.id : "guest";
}

export function getFriendLibraryItems(friend) {
  if (!friend || typeof friend !== "object") return [];
  if (friend.isRealUser) {
    return Array.isArray(friend.library) ? friend.library : [];
  }
  if (Array.isArray(friend.library) && friend.library.length > 0) {
    return friend.library;
  }
  const combined = [
    ...(Array.isArray(friend.favorites) ? friend.favorites : []),
    ...(Array.isArray(friend.sharedFavorites) ? friend.sharedFavorites : []),
  ];
  return combined;
}

function isNonSyntheticMediaKey(key) {
  if (!key) return false;
  const s = String(key).trim().toLowerCase();
  return Boolean(s) && !s.includes(":lib-") && !s.startsWith("lib-");
}

function normalizeFormat(item) {
  const raw = String(item?.category || item?.mediaType || "").trim().toLowerCase();
  if (raw.includes("show") || raw === "tv" || raw === "series") return "Shows";
  if (raw.includes("book")) return "Books";
  if (raw.includes("manga") || raw.includes("manhwa") || raw.includes("comic")) return "Manga";
  if (raw.includes("movie") || raw === "film") return "Movies";
  return "";
}

function getNumericRating(item) {
  const n = Number(item?.rating);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function extractTopGenres(items = [], limit = 3) {
  const counts = {};
  (Array.isArray(items) ? items : []).forEach((it) => {
    const rawGenres = Array.isArray(it?.genres)
      ? it.genres
      : typeof it?.genre === "string" && it.genre.trim()
      ? it.genre.split(",")
      : [];
    rawGenres.forEach((rawG) => {
      const g = normalizeGenre(rawG);
      if (g) counts[g] = (counts[g] || 0) + 1;
    });
  });

  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([g]) => g);
}

export function computeSharedTitles(myLib = [], theirLib = []) {
  const mine = Array.isArray(myLib) ? myLib : [];
  const theirs = Array.isArray(theirLib) ? theirLib : [];
  if (mine.length === 0 || theirs.length === 0) return [];

  const myKeys = new Set();
  const myTitles = new Set();
  mine.forEach((m) => {
    const mk = m?.mediaKey || m?.media_key;
    if (isNonSyntheticMediaKey(mk)) myKeys.add(String(mk).trim().toLowerCase());
    const t = String(m?.title || "").trim().toLowerCase();
    if (t) myTitles.add(t);
  });

  const seen = new Set();
  const matched = [];
  theirs.forEach((item) => {
    if (!item?.title) return;
    const titleKey = String(item.title).trim().toLowerCase();
    if (!titleKey || seen.has(titleKey)) return;
    const mk = item.mediaKey || item.media_key;
    const hasKeyMatch =
      isNonSyntheticMediaKey(mk) && myKeys.has(String(mk).trim().toLowerCase());
    if (hasKeyMatch || myTitles.has(titleKey)) {
      seen.add(titleKey);
      matched.push(item);
    }
  });

  return matched.sort((a, b) => {
    const pA = a.poster ? 1 : 0;
    const pB = b.poster ? 1 : 0;
    if (pB !== pA) return pB - pA;
    const fA = a.favorite ? 1 : 0;
    const fB = b.favorite ? 1 : 0;
    if (fB !== fA) return fB - fA;
    return (Number(b.rating) || 0) - (Number(a.rating) || 0);
  });
}

function buildGenreVector(items) {
  const vec = {};
  items.forEach((item) => {
    const rating = getNumericRating(item) ?? 4.2;
    const bonus = item?.status === "Completed" ? 1.2 : 1.0;
    const w = rating * bonus;

    const rawGenres = Array.isArray(item?.genres)
      ? item.genres
      : typeof item?.genre === "string" && item.genre.trim()
      ? item.genre.split(",")
      : [];

    rawGenres.forEach((rawG) => {
      const key = normalizeGenre(rawG);
      if (key) vec[key] = (vec[key] || 0) + w;
    });
  });
  return vec;
}

function cosineSimilarity(vecA, vecB, keys) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  keys.forEach((k) => {
    const a = vecA[k] || 0;
    const b = vecB[k] || 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  });
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

function computeMeanRating(items) {
  const rated = items.map(getNumericRating).filter((r) => r !== null);
  if (rated.length === 0) return 4.0;
  return rated.reduce((acc, r) => acc + r, 0) / rated.length;
}

function computeRatingAgreement(itemsA, itemsB) {
  const meanA = computeMeanRating(itemsA);
  const meanB = computeMeanRating(itemsB);

  const bByTitle = new Map();
  const bByKey = new Map();
  itemsB.forEach((it) => {
    const t = String(it?.title || "").trim().toLowerCase();
    if (t && !bByTitle.has(t)) bByTitle.set(t, it);
    const mk = it?.mediaKey || it?.media_key;
    if (isNonSyntheticMediaKey(mk)) {
      const k = String(mk).trim().toLowerCase();
      if (!bByKey.has(k)) bByKey.set(k, it);
    }
  });

  const pairs = [];
  itemsA.forEach((aItem) => {
    const mk = aItem?.mediaKey || aItem?.media_key;
    const fItem =
      (isNonSyntheticMediaKey(mk) && bByKey.get(String(mk).trim().toLowerCase())) ||
      bByTitle.get(String(aItem?.title || "").trim().toLowerCase());
    if (!fItem) return;

    const rA = getNumericRating(aItem);
    const rB = getNumericRating(fItem);
    if (rA !== null && rB !== null) {
      pairs.push({ rawA: rA, rawB: rB, centA: rA - meanA, centB: rB - meanB });
    }
  });

  if (pairs.length === 0) return { hasRatings: false, sim: 0 };
  if (pairs.length === 1) {
    const diff = Math.abs(pairs[0].rawA - pairs[0].rawB);
    return { hasRatings: true, sim: Math.max(0, Math.min(1, 1 - diff / 4)) };
  }

  const mCentA = pairs.reduce((s, p) => s + p.centA, 0) / pairs.length;
  const mCentB = pairs.reduce((s, p) => s + p.centB, 0) / pairs.length;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  pairs.forEach((p) => {
    const da = p.centA - mCentA;
    const db = p.centB - mCentB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  });

  if (varA > 1e-9 && varB > 1e-9) {
    const r = cov / Math.sqrt(varA * varB);
    return { hasRatings: true, sim: Math.max(0, Math.min(1, (r + 1) / 2)) };
  }

  const meanDiff =
    pairs.reduce((s, p) => s + Math.abs(p.centA - p.centB), 0) / pairs.length;
  return { hasRatings: true, sim: Math.max(0, Math.min(1, 1 - meanDiff / 4)) };
}

function computeFormatSimilarity(itemsA, itemsB) {
  const countsA = {};
  const countsB = {};
  FORMATS.forEach((fmt) => {
    countsA[fmt] = 0;
    countsB[fmt] = 0;
  });
  itemsA.forEach((it) => {
    const f = normalizeFormat(it);
    if (f) countsA[f] += 1;
  });
  itemsB.forEach((it) => {
    const f = normalizeFormat(it);
    if (f) countsB[f] += 1;
  });
  return cosineSimilarity(countsA, countsB, FORMATS);
}

/**
 * Single source of truth for taste match scoring across all pages.
 * Returns { score: null, topGenres: [], sharedCount: 0, sharedTitles: [] } if either library is empty.
 */
export function computeCanonicalMatch(myLib = [], theirLib = []) {
  const itemsA = Array.isArray(myLib) ? myLib : [];
  const itemsB = Array.isArray(theirLib) ? theirLib : [];

  if (itemsA.length === 0 || itemsB.length === 0) {
    return {
      score: null,
      topGenres: [],
      sharedCount: 0,
      sharedTitles: [],
    };
  }

  const sharedTitles = computeSharedTitles(itemsA, itemsB);
  const topGenres = extractTopGenres(itemsB, 3);

  const vecA = buildGenreVector(itemsA);
  const vecB = buildGenreVector(itemsB);
  const genreKeys = Array.from(new Set([...Object.keys(vecA), ...Object.keys(vecB)]));
  const genreSim = genreKeys.length > 0 ? cosineSimilarity(vecA, vecB, genreKeys) : 0;

  const { hasRatings, sim: ratingSim } = computeRatingAgreement(itemsA, itemsB);
  const overlapSim =
    sharedTitles.length / Math.max(1, Math.min(itemsA.length, itemsB.length));
  const fmtSim = computeFormatSimilarity(itemsA, itemsB);

  let blended;
  if (hasRatings) {
    blended = 0.55 * genreSim + 0.25 * ratingSim + 0.1 * overlapSim + 0.1 * fmtSim;
  } else if (sharedTitles.length > 0) {
    blended = 0.65 * genreSim + 0.2 * overlapSim + 0.15 * fmtSim;
  } else {
    blended = 0.8 * genreSim + 0.2 * fmtSim;
  }

  const score = Math.round(Math.min(100, Math.max(0, blended * 100)));

  return {
    score,
    topGenres,
    sharedCount: sharedTitles.length,
    sharedTitles,
  };
}

export function buildCanonicalMatchCacheKey(currentUserId, otherUserId, myCount, otherCount) {
  const viewer = String(currentUserId || getTasteMatchViewerId() || "guest");
  const other = String(otherUserId || "");
  return `${viewer}:${other}:${Number(myCount) || 0}:${Number(otherCount) || 0}`;
}

export function getCachedCanonicalMatch(currentUserId, otherUserId, myCount, otherCount) {
  if (!otherUserId) return null;
  const key = buildCanonicalMatchCacheKey(currentUserId, otherUserId, myCount, otherCount);
  return canonicalMatchCache.get(key) || null;
}

export function getLatestCachedMatchForPair(currentUserId, otherUserId) {
  if (!otherUserId) return null;
  const pairKey = `${String(currentUserId || getTasteMatchViewerId() || "guest")}:${String(otherUserId)}`;
  return latestMatchByPair.has(pairKey) ? latestMatchByPair.get(pairKey) : null;
}

function notifyTasteMatchListeners() {
  matchListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TASTE_MATCH_EVENT));
  }
}

export function subscribeTasteMatchUpdates(callback) {
  if (typeof callback !== "function") return () => {};
  matchListeners.add(callback);
  const onDomEvent = () => callback();
  if (typeof window !== "undefined") {
    window.addEventListener(TASTE_MATCH_EVENT, onDomEvent);
  }
  return () => {
    matchListeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener(TASTE_MATCH_EVENT, onDomEvent);
    }
  };
}

export function setCachedCanonicalMatch({
  currentUserId,
  otherUserId,
  myCount,
  otherCount,
  score,
  source = "python",
}) {
  if (!otherUserId) return;
  const normalizedScore =
    typeof score === "number" && Number.isFinite(score)
      ? Math.round(Math.min(100, Math.max(0, score)))
      : null;
  const key = buildCanonicalMatchCacheKey(currentUserId, otherUserId, myCount, otherCount);
  const pairKey = `${String(currentUserId || getTasteMatchViewerId() || "guest")}:${String(otherUserId)}`;
  const prev = canonicalMatchCache.get(key);

  if (prev && prev.score === normalizedScore && (prev.source === source || prev.source === "python")) {
    return;
  }

  canonicalMatchCache.set(key, { score: normalizedScore, source });
  latestMatchByPair.set(pairKey, normalizedScore);

  if (source === "python" || (prev && prev.score !== normalizedScore)) {
    notifyTasteMatchListeners();
  }
}

export function resolveFriendMatch({
  currentUserId,
  otherUserId,
  myLib = [],
  theirLib = [],
}) {
  const mine = Array.isArray(myLib) ? myLib : [];
  const theirs = Array.isArray(theirLib) ? theirLib : [];

  if (mine.length === 0 || theirs.length === 0) {
    return {
      score: null,
      topGenres: [],
      sharedCount: 0,
      sharedTitles: [],
    };
  }

  const cached = getCachedCanonicalMatch(currentUserId, otherUserId, mine.length, theirs.length);
  const sharedTitles = computeSharedTitles(mine, theirs);
  const topGenres = extractTopGenres(theirs, 3);

  if (cached) {
    return {
      score: cached.score,
      topGenres,
      sharedCount: sharedTitles.length,
      sharedTitles,
    };
  }

  const computed = computeCanonicalMatch(mine, theirs);
  if (otherUserId) {
    const key = buildCanonicalMatchCacheKey(currentUserId, otherUserId, mine.length, theirs.length);
    const pairKey = `${String(currentUserId || getTasteMatchViewerId() || "guest")}:${String(otherUserId)}`;
    canonicalMatchCache.set(key, { score: computed.score, source: "local" });
    latestMatchByPair.set(pairKey, computed.score);
  }
  return computed;
}
