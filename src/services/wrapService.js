/**
 * 35mm Wrap Data Engine
 * Computes deterministic Monthly & Yearly review metrics from libraryStore / socialService.
 * Ready for future backend REST swapping with zero UI changes.
 */

import { getLibrary } from "./libraryStore";
import { getProfile } from "./socialService";
import { isRealSupabaseUser, getSession } from "./authService";
import { currentUser, friendsList } from "../data/mockData";
import { resolveMediaPoster, isInvalidPoster } from "./posterHydration";
import { getWrapDate } from "../utils/completionDate";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";

/** @migration → `user_settings.wrap_public` column */
const WRAP_PRIVACY_KEY = "35mm_wrap_privacy";
const SOCIAL_STORAGE_KEY = "35mm_social_state";
const friendWrapPrivacyCache = new Map();

function normalizeLookupKey(val) {
  return String(val || "").trim().replace(/^@/, "").toLowerCase();
}

function cacheFriendWrapPrivacy(profile) {
  if (!profile || typeof profile !== "object") return;
  const entry = {
    isPrivate: Boolean(profile.isPrivate ?? profile.is_private),
    isFollowing: Boolean(profile.isFollowing),
    followStatus: profile.followStatus ?? null,
    wrapPublic:
      profile.wrapPublic !== undefined
        ? Boolean(profile.wrapPublic)
        : profile.wrap_public !== undefined
        ? Boolean(profile.wrap_public)
        : true,
  };
  if (profile.id) friendWrapPrivacyCache.set(String(profile.id), entry);
  const handleKey = normalizeLookupKey(profile.handle || profile.username);
  if (handleKey) friendWrapPrivacyCache.set(handleKey, entry);
}

function readMockFriendPrivacy(friendIdOrHandle) {
  const key = normalizeLookupKey(friendIdOrHandle);
  if (!key) return null;
  const mock = friendsList.find(
    (f) =>
      String(f.id || "").toLowerCase() === key ||
      normalizeLookupKey(f.handle || f.username) === key
  );
  if (!mock) return null;

  let isFollowing = true;
  let isPrivate = Boolean(mock.isPrivate);
  let wrapPublic = mock.wrapPublic !== false && mock.wrap_public !== false;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(SOCIAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.followingUserIds)) {
          isFollowing = parsed.followingUserIds.includes(mock.id);
        }
        const ov = parsed?.profileOverrides?.[mock.id];
        if (ov?.isPrivate !== undefined) isPrivate = Boolean(ov.isPrivate);
        if (ov?.wrapPublic !== undefined) wrapPublic = Boolean(ov.wrapPublic);
      }
    } catch {
      // ignore storage errors
    }
  }
  return { isPrivate, isFollowing, wrapPublic };
}

/**
 * Persisted wrap privacy (default true)
 */
export function getWrapPrivacy() {
  if (typeof window === "undefined") return true;
  try {
    const raw = localStorage.getItem(WRAP_PRIVACY_KEY);
    return raw === null ? true : JSON.parse(raw);
  } catch {
    return true;
  }
}

export function setWrapPrivacy(isPublic) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(WRAP_PRIVACY_KEY, JSON.stringify(Boolean(isPublic)));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Check if a friend's wrap is public (handles either a friend object or an id/handle string).
 */
export function isFriendWrapPublic(friendOrId) {
  if (!friendOrId) return true;

  if (typeof friendOrId === "object") {
    cacheFriendWrapPrivacy(friendOrId);
    const isPrivate = Boolean(friendOrId.isPrivate ?? friendOrId.is_private);
    const isFollowing = Boolean(
      friendOrId.isFollowing || friendOrId.followStatus === "accepted"
    );
    if (isPrivate && !isFollowing) return false;
    if (friendOrId.wrapPublic === false || friendOrId.wrap_public === false) {
      return false;
    }
    return true;
  }

  const rawKey = String(friendOrId).trim();
  const cached =
    friendWrapPrivacyCache.get(rawKey) ||
    friendWrapPrivacyCache.get(normalizeLookupKey(rawKey));
  if (cached) {
    const isFollowing = Boolean(
      cached.isFollowing || cached.followStatus === "accepted"
    );
    if (cached.isPrivate && !isFollowing) return false;
    return cached.wrapPublic !== false;
  }

  const mock = readMockFriendPrivacy(rawKey);
  if (mock) {
    if (mock.isPrivate && !mock.isFollowing) return false;
    return mock.wrapPublic !== false;
  }

  return true;
}

/**
 * Estimates consumption hours per medium
 */
function estimateHours(item) {
  const cat = (item.category || "").toLowerCase();
  if (cat.includes("movie") || cat.includes("film")) return 2.2;
  if (cat.includes("show") || cat.includes("series") || cat.includes("tv")) return 8.5;
  if (cat.includes("book")) return 6.8;
  if (cat.includes("manga")) return 2.4;
  return 2.0;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

/**
 * Core async wrap data fetcher
 * @param {Object} options
 * @param {string} [options.userId] - User ID (null for logged in user)
 * @param {'monthly' | 'yearly'} [options.periodType]
 * @param {number} [options.year] - e.g. 2026
 * @param {number} [options.month] - 1-12 (e.g. 11 for November)
 */
export async function getWrapData({
  userId = null,
  periodType = "monthly",
  year = new Date().getFullYear(),
  month = new Date().getMonth() + 1,
} = {}) {
  const sessionUser = getSession()?.user;
  const realSupabase = isRealSupabaseUser();
  const cleanUserId = normalizeLookupKey(userId);
  const sessionHandle = normalizeLookupKey(sessionUser?.username);
  const mockOwnHandle = normalizeLookupKey(currentUser.username);
  const isOwn =
    !userId ||
    userId === currentUser.id ||
    (!realSupabase && Boolean(cleanUserId) && cleanUserId === mockOwnHandle) ||
    Boolean(
      sessionUser &&
        !sessionUser.isGuest &&
        (userId === sessionUser.id ||
          (Boolean(cleanUserId) && Boolean(sessionHandle) && cleanUserId === sessionHandle))
    );

  // Resolve target user profile
  let targetUser = currentUser;
  let ownProfileResolved = null;
  let rawItems = [];
  let isLockedPrivate = false;
  let isHiddenWrap = false;

  if (isOwn) {
    const [lib, ownProfile] = await Promise.all([
      getLibrary({ requireLoaded: true }),
      getProfile().catch(() => null),
    ]);
    rawItems = lib;
    if (ownProfile) {
      ownProfileResolved = ownProfile;
      targetUser = ownProfile;
    } else if (sessionUser && !sessionUser.isGuest) {
      targetUser = {
        ...currentUser,
        id: sessionUser.id,
        name: sessionUser.name || sessionUser.username || "Curator",
        handle: sessionUser.username ? `@${String(sessionUser.username).replace(/^@/, "")}` : undefined,
        username: sessionUser.username ? `@${String(sessionUser.username).replace(/^@/, "")}` : undefined,
        avatar: sessionUser.avatar || currentUser.avatar,
      };
    }
  } else {
    try {
      const found = await getProfile(userId);
      if (found) {
        targetUser = found;
        cacheFriendWrapPrivacy(found);
        isLockedPrivate = Boolean(
          found.isPrivate && !found.isFollowing && found.followStatus !== "accepted"
        );
        isHiddenWrap = found.wrapPublic === false || found.wrap_public === false;
        if (isLockedPrivate || isHiddenWrap) {
          rawItems = [];
        } else {
          rawItems = found.library || (found.isRealUser ? [] : found.favorites || []);
        }
      } else if (realSupabase) {
        isHiddenWrap = true;
        rawItems = [];
        targetUser = {
          id: userId,
          name: cleanUserId || "Curator",
          handle: cleanUserId ? `@${cleanUserId}` : "@curator",
          avatar: currentUser.avatar,
          wrapPublic: false,
          isRealUser: true,
        };
      }
    } catch (error) {
      if (realSupabase) throw error;
      const found = friendsList.find(
        (f) =>
          f.id === userId ||
          normalizeLookupKey(f.handle || f.username) === cleanUserId
      );
      if (found) {
        targetUser = found;
        cacheFriendWrapPrivacy(found);
        isLockedPrivate = Boolean(found.isPrivate && !found.isFollowing);
        isHiddenWrap = found.wrapPublic === false || found.wrap_public === false;
        rawItems = isLockedPrivate || isHiddenWrap ? [] : (found.library || found.favorites || []);
      }
    }
  }

  const targetYear = Number(year);
  const targetMonth = Number(month);
  const targetMonthIndex = targetMonth - 1;
  const loggedYears = new Set();
  const periodItems = rawItems.filter((item) => {
    const date = getWrapDate(item);
    if (!date) return false;
    loggedYears.add(date.year);
    return date.year === targetYear && (periodType === "yearly" || date.month === targetMonth);
  });

  // 1. Overall volume & hours
  const totalLogged = periodItems.length;
  const estimatedHours = Math.round(
    periodItems.reduce((acc, item) => acc + estimateHours(item), 0)
  );

  // 2. Average rating
  const ratedItems = periodItems.filter((i) => Number(i.rating) > 0);
  const avgRatingNum =
    ratedItems.length > 0
      ? ratedItems.reduce((acc, i) => acc + Number(i.rating), 0) / ratedItems.length
      : 0;
  const avgRating = avgRatingNum.toFixed(1);

  // 3. Genre frequency & Top Genre
  const genreCounts = {};
  periodItems.forEach((item) => {
    const list = Array.isArray(item.genres)
      ? item.genres
      : typeof item.genres === "string"
      ? [item.genres]
      : item.genre
      ? [item.genre]
      : ["Cinema"];
    list.forEach((g) => {
      const norm = (g || "").trim();
      if (norm) {
        genreCounts[norm] = (genreCounts[norm] || 0) + 1;
      }
    });
  });

  const sortedGenres = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]);
  const topGenre = sortedGenres[0]?.[0] || "Cinema";
  const topGenreCount = sortedGenres[0]?.[1] || 0;
  const topGenrePct = totalLogged > 0 ? Math.round((topGenreCount / totalLogged) * 100) : 0;

  // 4. Format breakdown
  const formatCounts = { Movies: 0, Shows: 0, Books: 0, Manga: 0 };
  periodItems.forEach((item) => {
    const cat = (item.category || "").toLowerCase();
    if (cat.includes("show") || cat.includes("series") || cat.includes("tv")) formatCounts.Shows++;
    else if (cat.includes("book")) formatCounts.Books++;
    else if (cat.includes("manga")) formatCounts.Manga++;
    else formatCounts.Movies++;
  });

  const formatBreakdown = Object.entries(formatCounts).map(([format, count]) => ({
    format,
    count,
    pct: totalLogged > 0 ? Math.round((count / totalLogged) * 100) : 0,
  }));

  const topFormatEntry = [...formatBreakdown].sort((a, b) => b.count - a.count)[0];
  const topFormat = topFormatEntry?.format || "Movies";

  // 5. ALL archived titles for this period (sorted by completion date desc, then rating desc, real hydrated posters)
  const sortedTitles = [...periodItems].sort((a, b) => {
    const dateA = String(a.completedAt);
    const dateB = String(b.completedAt);
    if (dateB !== dateA) return dateB.localeCompare(dateA);
    const rA = Number(a.rating || 0);
    const rB = Number(b.rating || 0);
    return rB - rA;
  });

  const allTitles = await Promise.all(
    sortedTitles.map(async (item) => {
      if (!item.poster || isInvalidPoster(item.poster)) {
        try {
          const resolved = await resolveMediaPoster(item);
          if (resolved?.poster) {
            return { ...item, poster: resolved.poster };
          }
        } catch {
          // keep item.poster
        }
      }
      return item;
    })
  );

  // 6. Highlight note
  const monthName = MONTH_NAMES[targetMonthIndex];
  let highlightNote = "";
  if (periodType === "monthly") {
    highlightNote = `${topGenre} led ${topGenrePct}% of your ${monthName} logs across ${totalLogged} titles.`;
  } else {
    highlightNote = `Logged an estimated ${estimatedHours}h of storytelling in ${targetYear}.`;
  }

  const periodLabel =
    periodType === "monthly" ? `${monthName} ${targetYear}` : `${targetYear} Year in Review`;

  const rawHandle =
    targetUser.handle ||
    targetUser.username ||
    (isOwn && sessionUser && !sessionUser.isGuest ? sessionUser.username : "") ||
    (targetUser.name || "user").toLowerCase().replace(/\s+/g, "");
  const cleanHandle = String(rawHandle || "user").trim().replace(/^@/, "");
  const formattedHandle = cleanHandle ? `@${cleanHandle}` : "@curator";

  return {
    isOwn,
    user: {
      id: targetUser.id,
      name: targetUser.name,
      handle: formattedHandle,
      avatar: sanitizeImageUrl(targetUser.avatar) || currentUser.avatar,
      archetype: targetUser.archetype || "The Cinephile",
      tasteMatch: targetUser.tasteMatch ?? null,
    },
    periodType,
    loggedYears: [...loggedYears],
    monthName,
    year: targetYear,
    month: targetMonthIndex + 1,
    periodLabel,
    totalLogged,
    estimatedHours,
    avgRating,
    topGenre,
    topGenrePct,
    topFormat,
    formatBreakdown,
    allTitles,
    topTitles: allTitles,
    highlightNote,
    isLockedPrivate,
    isHiddenWrap,
    isPublic: isOwn
      ? ownProfileResolved
        ? Boolean(ownProfileResolved.wrapPublic)
        : getWrapPrivacy()
      : isFriendWrapPublic(targetUser),
  };
}
