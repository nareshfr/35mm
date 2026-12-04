import { searchMedia } from "./mediaSearch";
import { getMediaDetails, getSeasonEpisodes } from "./mediaDetails";
import {
  addWatchlistItems,
  addWatchedItems,
  getLibrary,
  getShowProgress,
  markSeasonCompleted,
  rateItem,
} from "./libraryStore";
import { isInvalidPoster, resolveMediaPoster } from "./posterHydration";
import { API_BASE_URL, buildTmdbUrl, getAuthHeaders } from "./apiConfig";
import { getProfile, getSocialDirectory, searchUsers } from "./socialService";
import { getTodayDateString } from "../utils/completionDate";

const PYTHON_API_URL = (import.meta.env?.VITE_PYTHON_API_URL || "")
  .trim()
  .replace(/\/+$/, "");

const ASSISTANT_TIMEOUT_MS = 9000;

const NUMBER_WORDS = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

const NAV_ROUTES = [
  {
    patterns: ["3d galaxy", "taste galaxy", "galaxy"],
    page: "Galaxy",
    targetNavId: "galaxy",
    label: "3D Galaxy",
  },
  {
    patterns: ["taste fusion", "fusion", "blend"],
    page: "Taste Fusion",
    targetNavId: "fusion",
    label: "Taste Fusion",
  },
  {
    patterns: ["my library", "library", "watchlist", "shelf", "shelves"],
    page: "My Library",
    targetNavId: "library",
    label: "Library",
  },
  {
    patterns: ["friends", "circle", "community"],
    page: "Friends",
    targetNavId: "friends",
    label: "Friends",
  },
  {
    patterns: ["2026 wrap", "wrap studio", "year in review", "wrap"],
    page: "Wrap",
    targetNavId: "profile",
    label: "2026 Wrap",
  },
  {
    patterns: ["my profile", "profile"],
    page: "Profile",
    targetNavId: "profile",
    label: "Profile",
  },
  {
    patterns: ["home", "feed"],
    page: "Home",
    targetNavId: "home",
    label: "Home",
  },
];

const PAGE_ID_TO_ROUTE = {
  home: { page: "Home", navId: "home", label: "Home" },
  library: { page: "My Library", navId: "library", label: "Library" },
  friends: { page: "Friends", navId: "friends", label: "Friends" },
  galaxy: { page: "Galaxy", navId: "galaxy", label: "3D Galaxy" },
  fusion: { page: "Taste Fusion", navId: "fusion", label: "Taste Fusion" },
  profile: { page: "Profile", navId: "profile", label: "Profile" },
  wrap: { page: "Wrap", navId: "profile", label: "2026 Wrap" },
};

function normalizeCommandText(raw) {
  let text = String(raw || "")
    .trim()
    .replace(/[?!.]+$/g, "")
    .replace(/\s+/g, " ");

  text = text.replace(
    /\bseason\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/gi,
    (_m, word) => `season ${NUMBER_WORDS[word.toLowerCase()] || word}`
  );
  return text;
}

function normalizeTitleKey(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[:\-–—'’`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findInLibrary(library, rawTitle, preferCategory = null) {
  const q = normalizeTitleKey(rawTitle);
  if (!q || !Array.isArray(library) || library.length === 0) return null;

  const exactMatches = library.filter((it) => normalizeTitleKey(it.title) === q);
  if (exactMatches.length > 0) {
    return (
      (preferCategory && exactMatches.find((m) => m.category === preferCategory)) ||
      exactMatches[0]
    );
  }

  const partialMatches = library.filter((it) => {
    const t = normalizeTitleKey(it.title);
    return t.startsWith(q) || t.includes(q);
  });
  if (partialMatches.length > 0) {
    return (
      (preferCategory && partialMatches.find((m) => m.category === preferCategory)) ||
      partialMatches[0]
    );
  }
  return null;
}

function pickBestSearchMatch(results, rawTitle) {
  if (!Array.isArray(results) || results.length === 0) return null;
  const q = normalizeTitleKey(rawTitle);
  return (
    results.find((r) => normalizeTitleKey(r.title) === q) ||
    results.find((r) => normalizeTitleKey(r.title).startsWith(q)) ||
    results[0]
  );
}

function mediaTypeHintToSearch(mediaType) {
  if (mediaType === "movie") return "movie";
  if (mediaType === "show") return "show";
  if (mediaType === "book") return "book";
  if (mediaType === "manga") return "manga";
  return undefined;
}

async function performAddToLibrary(title, { mediaType = null, status = "Planned" } = {}) {
  const results = await searchMedia(title, mediaTypeHintToSearch(mediaType)).catch(() => []);
  const match = pickBestSearchMatch(results, title);
  if (!match) {
    return { ok: false, message: `Couldn't find "${title}"` };
  }

  if (status === "Completed") {
    await addWatchedItems([
      {
        ...match,
        completedAt: getTodayDateString(),
        completedPrecision: "day",
      },
    ]);
    return { ok: true, message: `Marked ${match.title} completed ✓`, title: match.title };
  }

  await addWatchlistItems([match]);
  return { ok: true, message: `Added ${match.title} to Planned ✓`, title: match.title };
}

async function performMarkSeasonCompleted(title, seasonNum) {
  const library = await getLibrary().catch(() => []);
  let targetShow = findInLibrary(library, title, "Shows");

  if (!targetShow || targetShow.category !== "Shows") {
    const hits = await searchMedia(title, "show").catch(() => []);
    const best = pickBestSearchMatch(hits, title);
    if (best) {
      targetShow = targetShow?.category === "Shows" ? { ...best, ...targetShow } : best;
    }
  }

  if (!targetShow) {
    return { ok: false, message: `Couldn't find show "${title}"` };
  }

  const showCandidate = { ...targetShow, category: "Shows", mediaType: "show" };
  const [eps, details] = await Promise.all([
    getSeasonEpisodes(showCandidate.tmdbId || showCandidate, seasonNum).catch(() => []),
    getMediaDetails(showCandidate, "Shows").catch(() => null),
  ]);

  const epCount =
    (Array.isArray(eps) && eps.length > 0 ? eps.length : null) ||
    details?.seasonEpisodeCounts?.[String(seasonNum)] ||
    8;
  const mergedCounts = {
    ...(details?.seasonEpisodeCounts || {}),
    [String(seasonNum)]: epCount,
  };
  const totalSeasons = Math.max(Number(details?.totalSeasons || 1), seasonNum);

  const existingShow = findInLibrary(library, showCandidate.title, "Shows");
  const spExisting = existingShow
    ? getShowProgress({
        ...existingShow,
        totalSeasons,
        seasonEpisodeCounts: mergedCounts,
      })
    : null;
  const existingSeasonObj = spExisting?.seasons?.find((s) => s.seasonNumber === seasonNum);

  if (existingSeasonObj?.isCompleted) {
    return {
      ok: true,
      message: `${showCandidate.title} S${seasonNum} already complete ✓`,
      title: showCandidate.title,
    };
  }

  await markSeasonCompleted(existingShow || showCandidate, seasonNum, epCount, {
    totalSeasons,
    seasonEpisodeCounts: mergedCounts,
  });

  return {
    ok: true,
    message: `Marked ${showCandidate.title} S${seasonNum} complete ✓`,
    title: showCandidate.title,
  };
}

function mediaTypeToPreferCategory(mediaType) {
  if (mediaType === "show") return "Shows";
  if (mediaType === "movie") return "Movies";
  if (mediaType === "book") return "Books";
  if (mediaType === "manga") return "Manga";
  return null;
}

async function performMarkCompleted(title, { mediaType = null } = {}) {
  const library = await getLibrary().catch(() => []);
  const preferCat = mediaTypeToPreferCategory(mediaType);
  let target = findInLibrary(library, title, preferCat);

  if (!target) {
    const results = await searchMedia(title, mediaTypeHintToSearch(mediaType)).catch(() => []);
    target = pickBestSearchMatch(results, title);
  }

  if (!target) {
    return { ok: false, message: `Couldn't find "${title}"` };
  }

  await addWatchedItems([
    {
      ...target,
      completedAt: getTodayDateString(),
      completedPrecision: "day",
    },
  ]);

  return {
    ok: true,
    message: `Marked ${target.title} completed ✓`,
    title: target.title,
  };
}

async function performRateTitle(title, ratingVal, { mediaType = null } = {}) {
  const rawScore = Number(ratingVal);
  if (!Number.isFinite(rawScore) || rawScore < 0.5 || rawScore > 5) {
    return { ok: false, message: "Rating must be between 0.5 and 5.0" };
  }
  const clamped = Number(Math.min(5, Math.max(0.5, rawScore)).toFixed(1));
  const library = await getLibrary().catch(() => []);
  const preferCat = mediaTypeToPreferCategory(mediaType);
  const existing = findInLibrary(library, title, preferCat);

  if (existing) {
    await rateItem(existing.id, { rating: clamped });
    return {
      ok: true,
      message: `Rated ${existing.title} ${clamped.toFixed(1)}★ ✓`,
      title: existing.title,
    };
  }

  const results = await searchMedia(title, mediaTypeHintToSearch(mediaType)).catch(() => []);
  const match = pickBestSearchMatch(results, title);
  if (!match) {
    return { ok: false, message: `Couldn't find "${title}"` };
  }

  await addWatchedItems([
    {
      ...match,
      rating: clamped,
      completedAt: getTodayDateString(),
      completedPrecision: "day",
    },
  ]);
  return {
    ok: true,
    message: `Rated ${match.title} ${clamped.toFixed(1)}★ ✓`,
    title: match.title,
  };
}

async function performOpenFriendFusion(friendQuery, appActions) {
  const qClean = String(friendQuery || "").replace(/^@/, "").toLowerCase().trim();
  if (!qClean) return { ok: false, message: "Missing friend name" };

  let friends = await searchUsers(friendQuery).catch(() => []);
  if (!friends || friends.length === 0) {
    const dir = await getSocialDirectory().catch(() => ({ all: [] }));
    friends = dir?.all || [];
  }

  const matchedFriend =
    friends.find(
      (u) =>
        String(u.handle || "").replace(/^@/, "").toLowerCase() === qClean ||
        String(u.name || "").toLowerCase() === qClean
    ) ||
    friends.find(
      (u) =>
        String(u.name || "").toLowerCase().includes(qClean) ||
        String(u.handle || "").replace(/^@/, "").toLowerCase().includes(qClean)
    );

  if (!matchedFriend) {
    return { ok: false, message: `Couldn't find friend "${friendQuery}"` };
  }

  const targetProfile =
    (await getProfile(matchedFriend.id).catch(() => null)) || matchedFriend;
  const isLockedPrivate = Boolean(
    targetProfile.isPrivate &&
      !targetProfile.isFollowing &&
      targetProfile.followStatus !== "accepted"
  );
  if (isLockedPrivate) {
    const cleanHandle = String(
      targetProfile.handle || targetProfile.username || friendQuery || "user"
    )
      .trim()
      .replace(/^@/, "");
    return {
      ok: false,
      message: `This account is private — Follow @${cleanHandle} to unlock Taste Fusion`,
    };
  }

  if (appActions.onOpenFusion) {
    appActions.onOpenFusion(targetProfile.id || matchedFriend.id);
  } else {
    appActions.onNavigate?.("Taste Fusion");
  }

  const firstName = (targetProfile.name || matchedFriend.name || friendQuery).split(" ")[0];
  return {
    ok: true,
    message: `Blending taste with ${firstName} ✓`,
    targetNavId: "fusion",
  };
}

async function lookupTmdbFallbackItem(title, hintMediaType = null) {
  const endpoint = hintMediaType === "show" ? "/search/tv" : hintMediaType === "movie" ? "/search/movie" : "/search/multi";
  const url = buildTmdbUrl(endpoint, { query: title, language: "en-US" });
  if (!url) return null;

  try {
    const res = await fetch(url, API_BASE_URL ? { headers: getAuthHeaders() } : undefined);
    if (!res.ok) return null;
    const data = await res.json();
    const results = (Array.isArray(data?.results) ? data.results : []).filter(
      (r) => r && r.media_type !== "person"
    );
    const best =
      results.find((r) => !isInvalidPoster(r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : "")) ||
      results[0];
    if (!best) return null;

    const isTv = best.media_type === "tv" || hintMediaType === "show" || Boolean(best.first_air_date && !best.release_date);
    const resolvedTitle = best.title || best.name || title;
    const rawDate = best.release_date || best.first_air_date || "";
    const year = rawDate ? parseInt(rawDate.slice(0, 4), 10) : null;
    const poster = best.poster_path ? `https://image.tmdb.org/t/p/w500${best.poster_path}` : null;
    const backdrop = best.backdrop_path ? `https://image.tmdb.org/t/p/w1280${best.backdrop_path}` : poster;
    const rating =
      typeof best.vote_average === "number" && best.vote_average > 0
        ? Number((best.vote_average / 2).toFixed(1))
        : null;

    return {
      id: `tmdb-${isTv ? "s" : "m"}-${best.id}`,
      tmdbId: best.id,
      traktId: null,
      slug: null,
      title: resolvedTitle,
      year: Number.isFinite(year) ? year : null,
      mediaType: isTv ? "show" : "movie",
      category: isTv ? "Shows" : "Movies",
      poster,
      posterUrl: poster,
      backdrop,
      overview: best.overview || "",
      rating,
      genres: [],
    };
  } catch {
    return null;
  }
}

async function resolveVerifiedRecommendations(rawTitles, library, hintMediaType = null) {
  const watchedKeys = new Set(
    (Array.isArray(library) ? library : [])
      .map((it) => normalizeTitleKey(it.title))
      .filter(Boolean)
  );

  const uniqueCandidates = [];
  const seenCandidates = new Set();
  for (const t of Array.isArray(rawTitles) ? rawTitles : []) {
    const clean = String(t || "").trim();
    const key = normalizeTitleKey(clean);
    if (!clean || !key || seenCandidates.has(key) || watchedKeys.has(key)) continue;
    seenCandidates.add(key);
    uniqueCandidates.push(clean);
  }

  const searchResults = await Promise.all(
    uniqueCandidates.slice(0, 4).map(async (recTitle) => {
      if (hintMediaType === "book" || hintMediaType === "manga") {
        const hits = await searchMedia(recTitle, hintMediaType).catch(() => []);
        const best = pickBestSearchMatch(hits, recTitle);
        if (best && !watchedKeys.has(normalizeTitleKey(best.title))) {
          return {
            ...best,
            posterUrl: best.poster || best.poster_url || null,
          };
        }
        const category = hintMediaType === "book" ? "Books" : "Manga";
        const hydrated = await resolveMediaPoster({ title: recTitle, category }).catch(() => null);
        const poster = hydrated?.poster || null;
        return {
          id: `${hintMediaType}-${normalizeTitleKey(recTitle).replace(/\s+/g, "-")}`,
          title: recTitle,
          year: null,
          mediaType: hintMediaType,
          category,
          poster,
          posterUrl: poster,
          backdrop: hydrated?.backdrop || poster || null,
          rating: null,
          genres: [],
        };
      }

      const hits = await searchMedia(recTitle, mediaTypeHintToSearch(hintMediaType)).catch(() => []);
      let best = pickBestSearchMatch(hits, recTitle);

      // Backup 1: direct TMDB search when Trakt offline/missing
      if (!best) {
        best = await lookupTmdbFallbackItem(recTitle, hintMediaType);
      }

      // Backup 2: resolve poster via posterHydration if hit lacks posterUrl
      if (best && (!best.poster || isInvalidPoster(best.poster))) {
        const hydrated = await resolveMediaPoster(best).catch(() => null);
        if (hydrated?.poster && !isInvalidPoster(hydrated.poster)) {
          best = {
            ...best,
            poster: hydrated.poster,
            posterUrl: hydrated.poster,
            tmdbId: best.tmdbId || hydrated.tmdbId || null,
            backdrop: best.backdrop || hydrated.backdrop || null,
          };
        }
      }

      // Backup 3: resolve directly from title even if Trakt + TMDB keys unavailable
      if (!best) {
        const fallbackCategory = hintMediaType === "show" ? "Shows" : "Movies";
        const hydrated = await resolveMediaPoster({ title: recTitle, category: fallbackCategory }).catch(() => null);
        best = {
          id: `rec-${normalizeTitleKey(recTitle).replace(/\s+/g, "-")}`,
          title: recTitle,
          year: null,
          mediaType: hintMediaType === "show" ? "show" : "movie",
          category: fallbackCategory,
          poster: hydrated?.poster || null,
          posterUrl: hydrated?.poster || null,
          tmdbId: hydrated?.tmdbId || null,
          rating: null,
          genres: [],
        };
      }

      if (!best || watchedKeys.has(normalizeTitleKey(best.title))) return null;

      return {
        ...best,
        posterUrl: best.poster || best.posterUrl || null,
      };
    })
  );

  const verified = [];
  const seenVerified = new Set();
  for (const item of searchResults) {
    if (!item) continue;
    const key = normalizeTitleKey(item.title);
    if (seenVerified.has(key)) continue;
    seenVerified.add(key);
    verified.push(item);
    if (verified.length >= 3) break;
  }
  return verified;
}

function getPinnedIdsSet() {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem("35mm_pinned_favourites");
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function formatRatedTitle(item) {
  const title = String(item?.title || "").trim();
  const score = Number(item?.rating);
  if (Number.isFinite(score) && score > 0) {
    return `${title} (${score.toFixed(1)}★)`;
  }
  return title;
}

function buildCompactContext(library, directory) {
  const items = Array.isArray(library) ? library : [];
  const pinnedSet = getPinnedIdsSet();

  const libraryTitles = [];
  const seenTitles = new Set();
  const genreCounts = {};
  let totalGenreHits = 0;

  const lovedCandidates = [];
  const dislikedCandidates = [];

  items.forEach((item) => {
    const cleanTitle = String(item?.title || "").trim();
    const titleKey = cleanTitle.toLowerCase();

    if (cleanTitle && !seenTitles.has(titleKey)) {
      seenTitles.add(titleKey);
      libraryTitles.push(cleanTitle);

      const ratingNum = Number(item?.rating);
      const hasValidRating = item?.rating != null && Number.isFinite(ratingNum) && ratingNum > 0;
      const isPinnedOrFav = Boolean(item?.favorite || item?.is_favourite || pinnedSet.has(item?.id));

      if (hasValidRating && ratingNum <= 3.0) {
        dislikedCandidates.push({
          item,
          ratingNum,
        });
      } else if ((hasValidRating && ratingNum >= 4.0) || isPinnedOrFav) {
        lovedCandidates.push({
          item,
          score: hasValidRating ? ratingNum : 4.5,
          isPinnedOrFav: isPinnedOrFav ? 1 : 0,
        });
      }
    }

    const rawGenres = Array.isArray(item?.genres)
      ? item.genres
      : typeof item?.genre === "string"
      ? item.genre.split(",")
      : [];
    rawGenres.forEach((g) => {
      const norm = String(g || "").trim();
      if (norm) {
        genreCounts[norm] = (genreCounts[norm] || 0) + 1;
        totalGenreHits += 1;
      }
    });
  });

  const lovedTitles = lovedCandidates
    .sort((a, b) => {
      if (b.isPinnedOrFav !== a.isPinnedOrFav) return b.isPinnedOrFav - a.isPinnedOrFav;
      if (b.score !== a.score) return b.score - a.score;
      return String(b.item?.updatedAt || "").localeCompare(String(a.item?.updatedAt || ""));
    })
    .slice(0, 8)
    .map((entry) => formatRatedTitle(entry.item));

  const dislikedTitles = dislikedCandidates
    .sort((a, b) => a.ratingNum - b.ratingNum)
    .slice(0, 5)
    .map((entry) => formatRatedTitle(entry.item));

  const topGenres = Object.entries(genreCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([genre, count]) => {
      const pct = totalGenreHits > 0 ? Math.max(1, Math.round((count / totalGenreHits) * 100)) : 0;
      return `${genre} (${pct}%)`;
    });

  const friends = (Array.isArray(directory?.all) ? directory.all : [])
    .slice(0, 25)
    .map((u) => ({
      name: u.name || null,
      handle: u.handle || u.username || null,
    }));

  return {
    lovedTitles,
    dislikedTitles,
    topGenres,
    libraryTitles: libraryTitles.slice(0, 200),
    friends,
  };
}

async function fetchBackendAgent(message, context) {
  if (typeof fetch !== "function") return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASSISTANT_TIMEOUT_MS);

  try {
    const url = PYTHON_API_URL ? `${PYTHON_API_URL}/api/assistant` : "/api/assistant";
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, context }),
      signal: controller.signal,
    });
    if (res.status === 429) {
      return {
        actions: [{ type: "chat" }],
        reply: "Too many requests right now — try again in a bit.",
        source: "rate_limited",
      };
    }
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !Array.isArray(data.actions)) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function performSetTheme(themeSpec) {
  if (typeof document === "undefined") {
    return { ok: false, message: "Theme switching is unavailable" };
  }
  const root = document.documentElement;
  const currentlyDark =
    root.classList.contains("dark") || root.getAttribute("data-theme") === "dark";
  const req = String(themeSpec || "").trim().toLowerCase();

  let nextTheme;
  if (req === "dark" || req === "night") {
    nextTheme = "dark";
  } else if (req === "light" || req === "day") {
    nextTheme = "light";
  } else {
    nextTheme = currentlyDark ? "light" : "dark";
  }

  root.setAttribute("data-theme", nextTheme);
  if (nextTheme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  try {
    localStorage.setItem("mv-theme", nextTheme);
  } catch {
    // ignore storage limits
  }
  window.dispatchEvent(new CustomEvent("mv-theme-changed", { detail: nextTheme }));

  const label = nextTheme === "dark" ? "Dark" : "Light";
  return {
    ok: true,
    message: `Switched to ${label} mode ✓`,
  };
}

function matchNavigationCommand(text) {
  const m = text.match(
    /^(?:open|go\s+to|show(?:\s+me)?|navigate\s+to|view|take\s+me\s+to)\s+(?:the\s+|my\s+)?(.+)$/i
  );
  const candidate = (m ? m[1] : text).toLowerCase().trim();

  for (const route of NAV_ROUTES) {
    if (route.patterns.some((p) => candidate === p || (m && candidate.includes(p)))) {
      return route;
    }
  }
  return null;
}

function parseLocalClause(clause, lastTitle) {
  const mSa = clause.match(
    /^(?:(?:(?:i\s+)?just\s+)?(?:mark|set|log|finish|finished|complete|completed|watch|watched)\s+)?(?:season\s*|s)(\d{1,2})\s+(?:of\s+)?(.+?)(?:\s+(?:as\s+)?(?:completed|complete|watched|done|finished))?$/i
  );
  if (mSa) {
    const season = parseInt(mSa[1], 10);
    const title = mSa[2].replace(/\s+(?:as\s+)?(?:completed|complete|watched|done|finished)$/i, "").trim();
    if (season > 0 && title && !/\bwatchlist\b/i.test(title)) {
      return { type: "mark_season_completed", title, season, media_type: "show" };
    }
  }

  const mSb = clause.match(
    /^(?:(?:mark|set|log)\s+)?(.+?)\s+(?:season\s*|s)(\d{1,2})(?:\s+(?:as\s+)?(?:completed|complete|watched|done|finished))$/i
  );
  if (mSb) {
    const title = mSb[1].trim();
    const season = parseInt(mSb[2], 10);
    if (season > 0 && title) {
      return { type: "mark_season_completed", title, season, media_type: "show" };
    }
  }

  const mAdd = clause.match(
    /^(?:add\s+(.+?)\s+to\s+(?:my\s+)?(?:watchlist|watch\s+list|planned|queue|library)|(?:watchlist|plan(?:\s+to\s+watch)?)\s+(.+?))$/i
  );
  if (mAdd) {
    const title = (mAdd[1] || mAdd[2] || "").trim();
    if (title) return { type: "add_to_library", title, status: "Planned" };
  }

  const mRate = clause.match(
    /^(?:rate|give)\s+(.+?)\s+(?:a\s+|at\s+)?(\d(?:\.\d)?)(?:\s*\/\s*5|\s*stars?|\s*★)?$/i
  );
  if (mRate) {
    const rawT = mRate[1].trim();
    const title = ["it", "this", "that"].includes(rawT.toLowerCase()) && lastTitle ? lastTitle : rawT;
    const score = Number(mRate[2]);
    if (title && Number.isFinite(score) && score >= 0.5 && score <= 5) {
      return { type: "rate_title", title, rating: score };
    }
  }

  const mDone = clause.match(
    /^(?:(?:(?:i\s+)?just\s+)?(?:mark\s+)?(.+?)\s+(?:as\s+)?(?:watched|completed|complete|done|finished)|(?:(?:i\s+)?just\s+)?(?:finished|completed|watched)\s+(.+?))$/i
  );
  if (mDone) {
    const rawT = (mDone[1] || mDone[2] || "").replace(/^(?:mark|set)\s+/i, "").trim();
    if (rawT && !["it", "this", "that"].includes(rawT.toLowerCase())) {
      return { type: "mark_completed", title: rawT, status: "Completed" };
    }
  }

  return null;
}

function buildLocalRecommendFallback(inputText, library) {
  if (
    !/\b(?:suggest|recommend|recommendations?|what\s+should\s+i\s+(?:watch|read)|what\s+to\s+(?:watch|read)|similar\s+to|movies?\s+like|shows?\s+like)\b/i.test(
      inputText || ""
    )
  ) {
    return null;
  }

  const low = String(inputText || "").toLowerCase();
  const watched = new Set(
    (Array.isArray(library) ? library : []).map((it) => normalizeTitleKey(it.title)).filter(Boolean)
  );

  let mediaType = null;
  let pool = [];
  if (/\bmanga\b/.test(low)) {
    mediaType = "manga";
    pool = ["Monster", "20th Century Boys", "Pluto", "Vinland Saga", "Vagabond"];
  } else if (/\b(?:book|books|novel|novels|read)\b/.test(low)) {
    mediaType = "book";
    pool = ["Project Hail Mary", "Neuromancer", "Hyperion", "Piranesi", "Dune"];
  } else if (/\b(?:show|shows|series|tv)\b/.test(low)) {
    mediaType = "show";
    pool = ["Severance", "Mr. Robot", "Dark", "Chernobyl", "Mindhunter", "True Detective"];
  } else if (/\b(?:movie|movies|film|films|cinema)\b/.test(low)) {
    mediaType = "movie";
  }

  if (/\b(?:sci-fi|sci fi|scifi|tense|thriller|cyberpunk|mystery)\b/.test(low)) {
    pool = [
      ...pool,
      "Ex Machina",
      "Children of Men",
      "Annihilation",
      "Prisoners",
      "Arrival",
      "Sicario",
      "Upgrade",
      "Looper",
    ];
  }

  if (pool.length === 0) {
    pool = ["Ex Machina", "Children of Men", "Prisoners", "Annihilation", "Arrival", "Sicario"];
  }

  const picks = [];
  const seen = new Set();
  for (const t of pool) {
    const k = normalizeTitleKey(t);
    if (!seen.has(k) && !watched.has(k)) {
      seen.add(k);
      picks.push(t);
      if (picks.length >= 3) break;
    }
  }

  return picks.length > 0 ? { type: "recommend", media_type: mediaType, recommendations: picks } : null;
}

function normalizeImportPlatform(raw) {
  const key = String(raw || "").trim().toLowerCase();
  if (!key) return null;
  if (key === "letterboxd") return "letterboxd";
  if (key === "netflix") return "netflix";
  if (["prime", "prime video", "amazon", "amazon prime", "amazon prime video"].includes(key)) {
    return "prime";
  }
  if (["others", "other", "csv", "imdb", "goodreads", "mal", "myanimelist", "trakt"].includes(key)) {
    return "others";
  }
  return null;
}

function detectImportPlatformFromText(text) {
  const low = String(text || "").toLowerCase();
  if (/\bletterboxd\b/.test(low)) return "letterboxd";
  if (/\bnetflix\b/.test(low)) return "netflix";
  if (/\b(?:prime(?:\s+video)?|amazon)\b/.test(low)) return "prime";
  if (/\b(?:imdb|goodreads|mal|myanimelist|trakt|csv|other|others)\b/.test(low)) return "others";
  return null;
}

function getOpenImportReply(platform) {
  switch (platform) {
    case "letterboxd":
      return "Opened Letterboxd import — export your data from Letterboxd Settings → Data and drop the CSV here.";
    case "netflix":
      return "Opened Netflix import — grab your Viewing Activity CSV from Netflix Account settings and drop it here.";
    case "prime":
      return "Opened Prime Video import — request your ViewingHistory CSV from Amazon Account and drop it here.";
    case "others":
      return "Opened Others import — upload your IMDb, Goodreads, MAL, Trakt, or custom Title CSV here.";
    default:
      return "Opened library import — select a platform and drop your CSV file here.";
  }
}

function buildLocalFallbackPlan(inputText, library = []) {
  const clean = normalizeCommandText(inputText);
  if (!clean) return [];

  if (/\b(?:import|migrate|upload\s+(?:a\s+)?csv)\b/i.test(clean)) {
    return [{ type: "open_import", platform: detectImportPlatformFromText(clean) }];
  }

  const recPlan = buildLocalRecommendFallback(clean, library);
  if (recPlan) return [recPlan];

  const fusionMatch = clean.match(
    /^(?:compare(?:\s+taste)?(?:\s+with)?|blend(?:\s+taste)?(?:\s+with)?|taste\s+fusion(?:\s+with)?|fusion(?:\s+with)?)\s+(@?[\w.\-\s]+)$/i
  );
  if (fusionMatch) {
    return [{ type: "navigate", target_page: "fusion", friend_query: fusionMatch[1].trim() }];
  }

  const navRoute = matchNavigationCommand(clean);
  if (navRoute) {
    const targetPage = Object.keys(PAGE_ID_TO_ROUTE).find(
      (k) => PAGE_ID_TO_ROUTE[k].page === navRoute.page
    );
    return [{ type: "navigate", target_page: targetPage || "home" }];
  }

  if (/\b(?:dark\s+(?:mode|theme)|turn\s+(?:to\s+|on\s+)?dark|switch\s+(?:to\s+)?dark|go\s+dark|make\s+it\s+dark)\b/i.test(clean)) {
    return [{ type: "set_theme", theme: "dark" }];
  }
  if (/\b(?:light\s+(?:mode|theme)|turn\s+(?:to\s+|on\s+)?light|switch\s+(?:to\s+)?light|go\s+light|make\s+it\s+light)\b/i.test(clean)) {
    return [{ type: "set_theme", theme: "light" }];
  }
  if (/\b(?:toggle|switch|flip)\s+(?:the\s+)?(?:theme|mode)\b/i.test(clean)) {
    return [{ type: "set_theme", theme: "toggle" }];
  }

  // Multi-title wrapper check before splitting clauses on 'and'
  const multiAdd = clean.match(
    /^(?:add\s+(.+?)\s+to\s+(?:my\s+)?(?:watchlist|watch\s+list|planned|queue|library)|(?:watchlist|plan(?:\s+to\s+watch)?)\s+(.+?))$/i
  );
  if (multiAdd) {
    const rawList = (multiAdd[1] || multiAdd[2] || "").trim();
    const titles = rawList
      .split(/\s*(?:,|\band\b)\s*/i)
      .map((t) => t.trim())
      .filter(Boolean);
    if (titles.length >= 2) {
      return titles.map((t) => ({ type: "add_to_library", title: t, status: "Planned" }));
    }
  }

  const clauses = clean
    .split(/\s*(?:,|;|\band\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const actions = [];
  let lastTitle = null;
  for (const clause of clauses) {
    const parsed = parseLocalClause(clause, lastTitle);
    if (parsed) {
      if (parsed.title) lastTitle = parsed.title;
      actions.push(parsed);
    }
  }
  return actions;
}

async function runActionList(actions, replyText, appActions, librarySnapshot) {
  let targetNavId = null;
  let mutatedLibrary = false;
  let explicitNavHandled = false;
  let openedImportModal = false;
  let verifiedRecommendations = [];
  const stepMessages = [];
  let lastError = null;

  for (const action of actions) {
    if (!action || !action.type) continue;

    if (action.type === "add_to_library" && action.title) {
      const res = await performAddToLibrary(action.title, {
        mediaType: action.media_type,
        status: action.status || "Planned",
      });
      if (res.ok) {
        mutatedLibrary = true;
        targetNavId = "library";
        stepMessages.push(res.message);
      } else {
        lastError = res.message;
      }
    } else if (action.type === "mark_season_completed" && action.title) {
      const seasonNum = Math.max(1, parseInt(action.season, 10) || 1);
      const res = await performMarkSeasonCompleted(action.title, seasonNum);
      if (res.ok) {
        mutatedLibrary = true;
        targetNavId = "library";
        stepMessages.push(res.message);
      } else {
        lastError = res.message;
      }
    } else if (action.type === "mark_completed" && action.title) {
      const res = await performMarkCompleted(action.title, {
        mediaType: action.media_type,
      });
      if (res.ok) {
        mutatedLibrary = true;
        targetNavId = "library";
        stepMessages.push(res.message);
      } else {
        lastError = res.message;
      }
    } else if (action.type === "rate_title" && action.title && action.rating != null) {
      const res = await performRateTitle(action.title, action.rating, {
        mediaType: action.media_type,
      });
      if (res.ok) {
        mutatedLibrary = true;
        targetNavId = "library";
        stepMessages.push(res.message);
      } else {
        lastError = res.message;
      }
    } else if (action.type === "navigate") {
      if (action.friend_query) {
        const res = await performOpenFriendFusion(action.friend_query, appActions);
        if (res.ok) {
          targetNavId = res.targetNavId;
          explicitNavHandled = true;
          stepMessages.push(res.message);
        } else {
          lastError = res.message;
        }
      } else if (action.target_page) {
        const routeInfo = PAGE_ID_TO_ROUTE[String(action.target_page).toLowerCase()];
        if (routeInfo) {
          if (routeInfo.page === "Wrap" && appActions.onOpenWrap) {
            appActions.onOpenWrap(null);
          } else {
            appActions.onNavigate?.(routeInfo.page);
          }
          targetNavId = routeInfo.navId;
          explicitNavHandled = true;
          stepMessages.push(`Opened ${routeInfo.label} ✓`);
        }
      }
    } else if (action.type === "set_theme") {
      const res = performSetTheme(action.theme || action.title);
      if (res.ok) {
        stepMessages.push(res.message);
      } else {
        lastError = res.message;
      }
    } else if (action.type === "open_import") {
      const platform = normalizeImportPlatform(action.platform);
      appActions.onOpenImport?.(platform);
      openedImportModal = true;
      stepMessages.push(replyText || getOpenImportReply(platform));
    } else if (action.type === "recommend") {
      const verified = await resolveVerifiedRecommendations(
        action.recommendations,
        librarySnapshot,
        action.media_type
      );
      if (verified.length > 0) {
        verifiedRecommendations = verified;
        stepMessages.push(replyText || "Picks curated for your taste");
      } else {
        lastError = replyText || "Couldn't find unlogged recommendations right now";
      }
    } else if (action.type === "chat") {
      if (replyText) {
        stepMessages.push(replyText);
      }
    }
  }

  if (mutatedLibrary && !explicitNavHandled) {
    appActions.onNavigate?.("My Library");
  }

  const finalMessage =
    replyText?.trim() ||
    stepMessages[0] ||
    lastError ||
    "Try: 'Add LOST to watchlist' or 'Mark Stranger Things S2 done'";

  const anySucceeded =
    stepMessages.length > 0 || verifiedRecommendations.length > 0;
  const isChatReply =
    !mutatedLibrary &&
    !explicitNavHandled &&
    verifiedRecommendations.length === 0 &&
    (actions.some((a) => a?.type === "chat") || openedImportModal) &&
    Boolean(replyText?.trim() || stepMessages.length > 0);

  return {
    ok: anySucceeded,
    message:
      anySucceeded && replyText?.trim()
        ? replyText.trim()
        : stepMessages.join(" · ") || finalMessage,
    targetNavId:
      verifiedRecommendations.length > 0 && !mutatedLibrary && !explicitNavHandled
        ? null
        : targetNavId,
    isChatReply,
    recommendedItems: verifiedRecommendations,
    recommendations: verifiedRecommendations,
  };
}

/**
 * Parse natural English commands via Python Gemini FastAPI agent (`POST /api/assistant`),
 * falling back seamlessly to deterministic local parsing when offline or timed out,
 * and execute real single/multi-step updates + verified poster recommendations.
 *
 * @param {string} inputText
 * @param {{ onNavigate?: Function, onOpenFusion?: Function, onOpenWrap?: Function }} [appActions]
 * @returns {Promise<{ ok: boolean, message: string, targetNavId: string|null, recommendedItems: Array, recommendations: Array }>}
 */
export async function executeAssistantCommand(inputText, appActions = {}) {
  const clean = normalizeCommandText(inputText);
  if (!clean) {
    return {
      ok: false,
      message: "Try: 'Add LOST to watchlist' or 'Mark Stranger Things S2 done'",
      targetNavId: null,
      isChatReply: false,
      recommendedItems: [],
      recommendations: [],
    };
  }

  const [library, directory] = await Promise.all([
    getLibrary().catch(() => []),
    getSocialDirectory().catch(() => ({ all: [] })),
  ]);
  const context = buildCompactContext(library, directory);

  const backendRes = await fetchBackendAgent(inputText.trim(), context);
  if (backendRes?.source === "rate_limited") {
    return {
      ok: true,
      isChatReply: true,
      message: backendRes.reply || "Too many requests right now — try again in a bit.",
      source: "rate_limited",
    };
  }
  if (backendRes && Array.isArray(backendRes.actions) && backendRes.actions.length > 0) {
    return runActionList(backendRes.actions, backendRes.reply, appActions, library);
  }

  const localActions = buildLocalFallbackPlan(inputText, library);
  if (localActions.length > 0) {
    return runActionList(localActions, "", appActions, library);
  }

  return {
    ok: false,
    message:
      backendRes?.reply ||
      "Try: 'Add LOST to watchlist' or 'Mark Stranger Things S2 done'",
    targetNavId: null,
    isChatReply: false,
    recommendedItems: [],
    recommendations: [],
  };
}
