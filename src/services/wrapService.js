/**
 * 35mm Wrap Data Engine
 * Computes deterministic Monthly & Yearly review metrics from libraryStore / socialService.
 * Ready for future backend REST swapping with zero UI changes.
 */

import { getLibrary } from "./libraryStore";
import { getProfile } from "./socialService";
import { isRealSupabaseUser, getSession } from "./authService";
import { currentUser, friendsList, allMedia } from "../data/mockData";
import { resolveMediaPoster, isInvalidPoster } from "./posterHydration";
import { parseDateParts } from "../utils/completionDate";

/** @migration → `user_settings.wrap_public` column */
const WRAP_PRIVACY_KEY = "35mm_wrap_privacy";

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
 * Check if a friend's wrap is public
 */
export function isFriendWrapPublic(friendId) {
  if (!friendId) return true;
  // Mock friends default to public unless explicitly flagged
  return true;
}

/**
 * Deterministically distributes completed dates across 2026
 * Guarantees rich entries for November 2026 and throughout 2026.
 */
function enrichWithDate(item, index) {
  // Respect explicit "No date" cleared state when signed in or explicitly null
  if (item.completedAt === null && item.completedPrecision === null && item.status === "Completed") {
    return {
      ...item,
      completedAtDate: null,
      completedYear: null,
      completedMonth: null,
      effectivePrecision: null,
    };
  }

  if (item.completedAt) {
    const parts = parseDateParts(item.completedAt);
    if (parts) {
      return {
        ...item,
        completedAtDate: new Date(parts.year, parts.month - 1, parts.day, 12, 0, 0),
        completedYear: parts.year,
        completedMonth: parts.month, // 1-12
        effectivePrecision: item.completedPrecision || "day",
        hasExplicitDate: true,
      };
    }
  }

  // Deterministic hash based on title + index (for legacy mock/un-dated items)
  let hash = 0;
  const str = (item.title || "") + String(index);
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const abs = Math.abs(hash);

  // Cluster: 45% in Nov 2026 (month index 10), rest distributed across Jan-Oct 2026
  const isNov = abs % 10 < 5;
  const month = isNov ? 10 : abs % 10;
  const day = (abs % 27) + 1;
  const date = new Date(2026, month, day, 12, 0, 0);

  return {
    ...item,
    completedAtDate: date,
    completedYear: 2026,
    completedMonth: month + 1,
    effectivePrecision: "day",
    hasExplicitDate: false,
  };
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
  year = 2026,
  month = 11,
} = {}) {
  const sessionUser = getSession()?.user;
  const isOwn =
    !userId ||
    userId === currentUser.id ||
    Boolean(sessionUser && !sessionUser.isGuest && userId === sessionUser.id);

  // Resolve target user profile
  let targetUser = currentUser;
  let rawItems = [];

  const realSupabase = isRealSupabaseUser();
  if (isOwn) {
    try {
      const [lib, ownProfile] = await Promise.all([
        getLibrary(),
        getProfile().catch(() => null),
      ]);
      rawItems = realSupabase
        ? Array.isArray(lib)
          ? lib
          : []
        : Array.isArray(lib) && lib.length > 0
        ? lib
        : allMedia;
      if (ownProfile) {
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
    } catch {
      rawItems = realSupabase ? [] : allMedia;
    }
  } else {
    try {
      const found = await getProfile(userId);
      if (found) {
        targetUser = found;
        const isLockedPrivate = Boolean(found.isPrivate && !found.isFollowing);
        const isHiddenWrap = found.wrapPublic === false;
        if (isLockedPrivate || isHiddenWrap) {
          rawItems = [];
        } else if (found.isRealUser) {
          rawItems = Array.isArray(found.library) ? found.library : [];
        } else {
          rawItems = [
            ...(Array.isArray(found.library) ? found.library : []),
            ...(Array.isArray(found.favorites) ? found.favorites : []),
            ...(Array.isArray(found.sharedFavorites) ? found.sharedFavorites : []),
          ];
        }
      }
    } catch {
      const found = friendsList.find((f) => f.id === userId);
      if (found) {
        targetUser = found;
        rawItems = found.library || found.favorites || [];
      }
    }

    if (rawItems.length === 0 && !realSupabase && !targetUser?.isRealUser) {
      rawItems = allMedia.slice(0, 8);
    }
  }

  // Enrich items with deterministic completed dates
  const enriched = rawItems.map((item, idx) => enrichWithDate(item, idx));

  // Filter by period respecting completion precision ('day' | 'month' | 'year')
  const targetYear = Number(year) || 2026;
  const targetMonthIndex = (Number(month) || 11) - 1; // 0-indexed
  const targetMonth = targetMonthIndex + 1; // 1-indexed

  let periodItems = [];
  if (periodType === "monthly") {
    // Monthly Wrap includes 'day' and 'month' items matching that month/year (excludes 'year'-only items)
    periodItems = enriched.filter((item) => {
      if (!item.completedAtDate || !item.effectivePrecision) return false;
      if (item.effectivePrecision === "year") return false;
      return item.completedYear === targetYear && item.completedMonth === targetMonth;
    });

    // Demo-only safeguard for mock guest mode (never inject 'year'-only items or out-of-period explicit dates)
    if (!realSupabase && !targetUser?.isRealUser && periodItems.length < 9) {
      const existingIds = new Set(periodItems.map((i) => i.id || i.title));
      const needed = 12 - periodItems.length;
      const additional = enriched
        .filter(
          (i) =>
            !existingIds.has(i.id || i.title) &&
            !i.hasExplicitDate &&
            i.effectivePrecision !== "year" &&
            i.completedAtDate !== null
        )
        .slice(0, needed);
      periodItems = [...periodItems, ...additional];
    }
  } else {
    // Yearly Wrap includes 'day', 'month', and 'year' items matching that year
    periodItems = enriched.filter((item) => {
      if (!item.completedAtDate || !item.effectivePrecision) return false;
      return item.completedYear === targetYear;
    });

    if (!realSupabase && !targetUser?.isRealUser && periodItems.length < 9) {
      const existingIds = new Set(periodItems.map((i) => i.id || i.title));
      const needed = 12 - periodItems.length;
      const additional = enriched
        .filter(
          (i) =>
            !existingIds.has(i.id || i.title) &&
            !i.hasExplicitDate &&
            i.completedAtDate !== null
        )
        .slice(0, needed);
      periodItems = [...periodItems, ...additional];
    }
  }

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
      : totalLogged > 0
      ? 4.7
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
  const topGenre = sortedGenres[0]?.[0] || (totalLogged > 0 ? "Sci-Fi" : "Cinema");
  const topGenreCount = sortedGenres[0]?.[1] || (totalLogged > 0 ? Math.max(1, Math.round(totalLogged * 0.4)) : 0);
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

  // 5. Up to 12 Top Standouts (sorted by rating descending, real hydrated posters)
  const sortedTitles = [...periodItems].sort((a, b) => {
    const rA = Number(a.rating || 0);
    const rB = Number(b.rating || 0);
    return rB - rA;
  });

  const topTitles = await Promise.all(
    sortedTitles.slice(0, 12).map(async (item) => {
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
  const monthName = MONTH_NAMES[targetMonthIndex] || "November";
  let highlightNote = "";
  if (periodType === "monthly") {
    highlightNote = `${topGenre} led ${topGenrePct}% of your ${monthName} logs across ${totalLogged} titles.`;
  } else {
    highlightNote = `Peak season in Autumn · Logged an estimated ${estimatedHours}h of storytelling in ${targetYear}.`;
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
      avatar: targetUser.avatar,
      archetype: targetUser.archetype || "The Cinephile",
      tasteMatch: targetUser.tasteMatch || 92,
    },
    periodType,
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
    topTitles,
    highlightNote,
    isPublic: isOwn ? getWrapPrivacy() : isFriendWrapPublic(targetUser.id),
  };
}
