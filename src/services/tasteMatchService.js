import { compareTaste, sharedPairs, tasteItems } from "../utils/tasteComparison.js";
import { withTasteMetadata } from "./tasteMetadata";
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
  return sharedPairs(tasteItems(myLib), tasteItems(theirLib)).map(([, item]) => item);
}

export function computeCanonicalMatch(myLib = [], theirLib = []) {
  const mine = tasteItems(myLib).map(withTasteMetadata);
  const theirs = tasteItems(theirLib).map(withTasteMetadata);
  const { score, pairs, evidence } = compareTaste(mine, theirs);
  return {
    score, evidence, pairs,
    topGenres: score === null ? [] : extractTopGenres(theirs, 3),
    sharedCount: pairs.length,
    sharedTitles: pairs.map(([, item]) => item),
  };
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

// Only search results without libraries use the last known score. Recompute from
// visible libraries even when an edit leaves the number of titles unchanged.
export function setCachedCanonicalMatch({ currentUserId, otherUserId, score }) {
  if (!otherUserId) return;
  const key = String(currentUserId || getTasteMatchViewerId()) + ":" + otherUserId;
  if (latestMatchByPair.get(key) === score) return;
  latestMatchByPair.set(key, score);
  notifyTasteMatchListeners();
}

export function resolveFriendMatch({ currentUserId, otherUserId, myLib = [], theirLib = [] }) {
  const result = computeCanonicalMatch(myLib, theirLib);
  if (otherUserId) {
    latestMatchByPair.set(String(currentUserId || getTasteMatchViewerId()) + ":" + otherUserId, result.score);
  }
  return result;
}
