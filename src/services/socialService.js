/**
 * Social Service Module
 *
 * Manages user social interactions (Followers / Following / Profile lookup).
 * Backed by localStorage + seeded mock profiles with async Promise APIs.
 * Includes clear TODOs for replacing with backend REST endpoints.
 */

import { currentUser, friendsList } from "../data/mockData";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getSession } from "./authService";
import { getLibrary, computeMediaKey, mapDbRowToUiItem } from "./libraryStore";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(val) {
  return UUID_REGEX.test(String(val || "").trim());
}

// Explicit public columns for `public.profiles` — never select `email` or `age` for other users.
const PUBLIC_PROFILE_COLUMNS =
  "id, handle, display_name, bio, archetype, primary_medium, avatar_url, banner_url, is_private, wrap_public, pinned_media_ids, created_at";

function escapeIlikeLiteral(val) {
  return String(val || "").replace(/([%_\\])/g, "\\$1");
}

// Optimistic follow overrides for real Supabase user IDs (`targetUserId -> 'accepted' | 'pending' | null`)
const sbFollowOverrides = new Map();

function getActiveSupabaseUser() {
  if (!isSupabaseConfigured) return null;
  const session = getSession();
  if (session?.user?.id && !session.user.isGuest) {
    return session.user;
  }
  return null;
}

function resolveEffectiveFollows(followsRows, currentUserId) {
  const effective = (Array.isArray(followsRows) ? followsRows : [])
    .map((row) => ({ ...row, status: row.status || "accepted" }))
    .filter((row) => {
      if (row.follower_id === currentUserId && sbFollowOverrides.has(row.following_id)) {
        return sbFollowOverrides.get(row.following_id) !== null;
      }
      return true;
    })
    .map((row) => {
      if (row.follower_id === currentUserId && sbFollowOverrides.has(row.following_id)) {
        return { ...row, status: sbFollowOverrides.get(row.following_id) };
      }
      return row;
    });

  sbFollowOverrides.forEach((status, targetId) => {
    if (
      status &&
      !effective.some((r) => r.follower_id === currentUserId && r.following_id === targetId)
    ) {
      effective.push({ follower_id: currentUserId, following_id: targetId, status });
    }
  });

  return effective;
}

const TASTE_MATCH_STORAGE_KEY = "35mm_taste_match_cache";
const tasteMatchCache = new Map();

function getTasteMatchViewerKey() {
  const sbUser = getActiveSupabaseUser();
  return sbUser?.id || "guest";
}

function readTasteMatchStorage() {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(TASTE_MATCH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getCachedFriendTasteMatch(friendId) {
  if (!friendId) return null;
  const key = `${getTasteMatchViewerKey()}:${String(friendId)}`;
  if (tasteMatchCache.has(key)) return tasteMatchCache.get(key);
  const stored = readTasteMatchStorage();
  if (typeof stored[key] === "number" && Number.isFinite(stored[key])) {
    tasteMatchCache.set(key, stored[key]);
    return stored[key];
  }
  return null;
}

export function cacheFriendTasteMatch(friendId, matchPct) {
  if (!friendId || typeof matchPct !== "number" || !Number.isFinite(matchPct)) return;
  const rounded = Math.min(99, Math.max(0, Math.round(matchPct)));
  const key = `${getTasteMatchViewerKey()}:${String(friendId)}`;
  const prev = getCachedFriendTasteMatch(friendId);
  if (prev === rounded) return;
  tasteMatchCache.set(key, rounded);
  if (typeof window !== "undefined") {
    try {
      const stored = readTasteMatchStorage();
      stored[key] = rounded;
      sessionStorage.setItem(TASTE_MATCH_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // ignore storage errors
    }
  }
  emitSocialUpdate();
}

function normalizeQuickGenre(raw) {
  const lower = String(raw || "").trim().toLowerCase();
  if (!lower) return "";
  if (lower === "science fiction" || lower === "sci-fi" || lower === "sci fi" || lower === "scifi") {
    return "Sci-Fi";
  }
  if (lower === "historical" || lower === "historical drama") return "Historical Drama";
  if (lower === "anime" || lower === "animation") return "Animation";
  return lower.replace(/\b\w/g, (c) => c.toUpperCase());
}

function computeTasteMatchQuick(myLib, theirLib) {
  const mine = Array.isArray(myLib) ? myLib : [];
  const theirs = Array.isArray(theirLib) ? theirLib : [];
  if (mine.length === 0 || theirs.length === 0) return 75;

  const buildVec = (items) => {
    const vec = {};
    for (const item of items) {
      const rating = typeof item.rating === "number" && item.rating > 0 ? item.rating : 4.2;
      const bonus = item.status === "Completed" ? 1.2 : 1.0;
      const w = rating * bonus;
      const genres = Array.isArray(item.genres) && item.genres.length > 0 ? item.genres : ["Cinema"];
      for (const g of genres) {
        const key = normalizeQuickGenre(g);
        if (key) vec[key] = (vec[key] || 0) + w;
      }
    }
    return vec;
  };

  const uVec = buildVec(mine);
  const fVec = buildVec(theirs);
  const allKeys = Array.from(new Set([...Object.keys(uVec), ...Object.keys(fVec)]));
  if (allKeys.length === 0) return 75;

  const top6Names = allKeys
    .map((g) => ({
      g,
      score: (uVec[g] || 0) * (fVec[g] || 0) * 2 + (uVec[g] || 0) + (fVec[g] || 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.g);

  let dot = 0;
  let magU = 0;
  let magF = 0;
  top6Names.forEach((k) => {
    const u = uVec[k] || 0;
    const f = fVec[k] || 0;
    dot += u * f;
    magU += u * u;
    magF += f * f;
  });
  const cosine = magU === 0 || magF === 0 ? 0.5 : dot / (Math.sqrt(magU) * Math.sqrt(magF));
  return Math.min(99, Math.max(48, Math.round(cosine * 100)));
}

function isNonSyntheticMediaKey(key) {
  if (!key) return false;
  const s = String(key).trim().toLowerCase();
  return Boolean(s) && !s.includes(":lib-") && !s.startsWith("lib-");
}

function computeSharedTitles(myLib, theirLib) {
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
    const hasKeyMatch = isNonSyntheticMediaKey(mk) && myKeys.has(String(mk).trim().toLowerCase());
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

function buildLibraryStats(items) {
  const list = Array.isArray(items) ? items : [];
  return {
    movies: list.filter((m) => m.category === "Movies").length,
    shows: list.filter((m) => m.category === "Shows").length,
    books: list.filter((m) => m.category === "Books").length,
    manga: list.filter((m) => m.category === "Manga").length,
  };
}

function extractTopGenresFromLibrary(items, fallbackArchetype) {
  const counts = {};
  (Array.isArray(items) ? items : []).forEach((it) => {
    (Array.isArray(it.genres) ? it.genres : []).forEach((g) => {
      counts[g] = (counts[g] || 0) + 1;
    });
  });
  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([g]) => g);
  if (sorted.length > 0) return sorted;
  return fallbackArchetype ? [fallbackArchetype] : ["Cinema", "Series"];
}

function mapSupabaseProfileRow(row, sbUser, state, counts = null, extra = {}) {
  const id = row?.id || sbUser?.id || "";
  const cleanHandle = (row?.handle || sbUser?.username || "explorer").replace(/^@/, "");
  const isOwn = sbUser ? id === sbUser.id : true;
  const displayName =
    String(row?.display_name || row?.full_name || (isOwn ? sbUser?.name : "") || "").trim() ||
    cleanHandle;

  const followersCount =
    counts?.followersCount !== undefined
      ? counts.followersCount
      : 0;
  const followingCount =
    counts?.followingCount !== undefined
      ? counts.followingCount
      : 0;

  const library = Array.isArray(extra.library) ? extra.library : [];
  const favorites = library.filter((m) => m.favorite);
  const sharedFavorites = Array.isArray(extra.sharedFavorites) ? extra.sharedFavorites : [];
  const sharedCount =
    extra.sharedCount !== undefined ? extra.sharedCount : sharedFavorites.length;

  return {
    id,
    name: displayName,
    handle: `@${cleanHandle}`,
    username: `@${cleanHandle}`,
    bio: row?.bio || "",
    archetype: row?.archetype || "",
    primaryMedium: row?.primary_medium || "Movies",
    avatar:
      sanitizeImageUrl(row?.avatar_url) ||
      (isOwn ? sanitizeImageUrl(sbUser?.avatar) : "") ||
      "",
    banner: sanitizeImageUrl(row?.banner_url) || currentUser.banner,
    isPrivate: Boolean(row?.is_private),
    wrapPublic: row?.wrap_public !== undefined ? Boolean(row.wrap_public) : true,
    pinnedMediaIds: Array.isArray(row?.pinned_media_ids) ? row.pinned_media_ids : null,
    followersCount,
    followingCount,
    isFollowing: Boolean(extra.isFollowing),
    isRequested: Boolean(extra.isRequested),
    followStatus: extra.followStatus ?? (extra.isFollowing ? "accepted" : extra.isRequested ? "pending" : null),
    followsYou: Boolean(extra.followsYou),
    isMutual: Boolean(extra.isFollowing && extra.followsYou),
    followedByIds: Array.isArray(extra.followedByIds) ? extra.followedByIds : [],
    mutualFriends: Array.isArray(extra.mutualFriends) ? extra.mutualFriends : [],
    library,
    favorites,
    sharedFavorites,
    sharedCount,
    stats: isOwn && !extra.library ? { movies: 0, shows: 0, books: 0, manga: 0 } : buildLibraryStats(library),
    topGenres: extractTopGenresFromLibrary(library, row?.archetype),
    tasteMatch: extra.tasteMatch ?? 78,
    isOwnProfile: isOwn,
    isRealUser: true,
    isSupabaseProfile: true,
  };
}

/** @migration → `social_graph` table (follower_id, followee_id + RLS) */
const SOCIAL_STORAGE_KEY = "35mm_social_state";
const SOCIAL_EVENT = "35mm:social-updated";

// Additional mock community members to populate followers/following lists
const COMMUNITY_USERS = [
  {
    id: "f5",
    name: "Jordan Blake",
    handle: "@jordan_noir",
    avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=300&auto=format&fit=crop&q=80",
    banner: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800&auto=format&fit=crop&q=80",
    bio: "Neo-noir cinephile, exploring psychological tension and brutalist architecture in media.",
    archetype: "The Neo-Noir Minimalist",
    tasteMatch: 85,
    topGenres: ["Neo-Noir", "Psychological Thriller", "Mystery"],
    followersCount: 310,
    followingCount: 142,
    followsYou: true,
    followedByIds: ["f1", "f3"],
    sharedFavorites: [
      { title: "Blade Runner 2049", category: "Movies", year: 2017, rating: 4.7, poster: "https://image.tmdb.org/t/p/w500/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg" },
      { title: "Drive", category: "Movies", year: 2011, rating: 4.8, poster: "https://image.tmdb.org/t/p/w500/602vevIURmpC8axiQI57P4vdRfn.jpg" },
      { title: "Severance", category: "Shows", year: 2022, rating: 4.8, poster: "https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg" },
    ],
  },
  {
    id: "f6",
    name: "Maya Lin",
    handle: "@maya_scifi",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=300&auto=format&fit=crop&q=80",
    banner: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80",
    bio: "Hard SF reader and speculative worldbuilding critic.",
    archetype: "The Speculative Architect",
    tasteMatch: 91,
    topGenres: ["Hard Sci-Fi", "Speculative Fiction", "Cosmic Horror"],
    followersCount: 420,
    followingCount: 88,
    followsYou: true,
    followedByIds: ["f2"],
    sharedFavorites: [
      { title: "Arrival", category: "Movies", year: 2016, rating: 4.8, poster: "https://image.tmdb.org/t/p/w500/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg" },
      { title: "Dune: Part Two", category: "Movies", year: 2024, rating: 4.9, poster: "https://image.tmdb.org/t/p/w500/czembW0Rk1Ke7lCJGahbOhdCuhV.jpg" },
      { title: "Project Hail Mary", category: "Books", year: 2021, rating: 4.8, poster: "https://covers.openlibrary.org/b/id/11200092-L.jpg" },
    ],
  },
  {
    id: "f7",
    name: "Lucas Moreau",
    handle: "@lucas_auteur",
    avatar: "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=300&auto=format&fit=crop&q=80",
    banner: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80",
    bio: "35mm analog devotee, auteur cinema archivist, and sound design appreciator.",
    archetype: "The Celluloid Purist",
    tasteMatch: 82,
    topGenres: ["Auteur Cinema", "Drama", "Psychological Thriller"],
    followersCount: 156,
    followingCount: 95,
    followsYou: false,
    followedByIds: ["f1", "f2"],
    sharedFavorites: [
      { title: "Oppenheimer", category: "Movies", year: 2023, rating: 4.9, poster: "https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg" },
      { title: "Interstellar", category: "Movies", year: 2014, rating: 4.9, poster: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg" },
    ],
  },
  {
    id: "f8",
    name: "Priya Sharma",
    handle: "@priya_stream",
    avatar: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=300&auto=format&fit=crop&q=80",
    banner: "https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=800&auto=format&fit=crop&q=80",
    bio: "Hyper-focused on high-octane cyberpunk anime, fluid sakuga, and worldbuilding.",
    archetype: "The Kinetic Animator",
    tasteMatch: 87,
    topGenres: ["Cyberpunk", "Animation", "Dark Fantasy"],
    followersCount: 265,
    followingCount: 112,
    followsYou: true,
    followedByIds: ["f3"],
    sharedFavorites: [
      { title: "Arcane", category: "Shows", year: 2021, rating: 4.9, poster: "https://image.tmdb.org/t/p/w500/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg" },
      { title: "Berserk", category: "Manga", year: 1989, rating: 5.0, poster: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30002-Cul4OeN7bYtn.jpg" },
    ],
  },
];

// Initial seeded social state
function getInitialSocialState() {
  return {
    // Current user's following IDs
    followingUserIds: ["f1", "f2", "f3"],
    // Mapping of userId -> custom followers count override
    followerCountOverrides: {
      u1: 128,
      f1: 242,
      f2: 178,
      f3: 195,
      f4: 84,
      f5: 310,
      f6: 420,
      f7: 156,
      f8: 265,
    },
    // Mapping of userId -> custom following count override
    followingCountOverrides: {
      u1: 94,
      f1: 110,
      f2: 89,
      f3: 140,
      f4: 52,
      f5: 142,
      f6: 88,
      f7: 95,
      f8: 112,
    },
    // User profile edits override
    profileOverrides: {},
  };
}

function readSocialState() {
  if (typeof window === "undefined") return getInitialSocialState();
  try {
    const raw = localStorage.getItem(SOCIAL_STORAGE_KEY);
    if (!raw) {
      const initial = getInitialSocialState();
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!parsed.profileOverrides || typeof parsed.profileOverrides !== "object") {
      parsed.profileOverrides = {};
    }
    if (!Array.isArray(parsed.followingUserIds)) {
      parsed.followingUserIds = ["f1", "f2", "f3"];
    }
    return parsed;
  } catch {
    return getInitialSocialState();
  }
}

function writeSocialState(state, { throwOnError = false } = {}) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(SOCIAL_EVENT));
  } catch (err) {
    console.warn("[socialService] Failed to persist social state:", err?.message || err);
    if (throwOnError) {
      throw new Error("Could not save changes locally (browser storage limit reached). Try a smaller image.");
    }
  }
}

function emitSocialUpdate() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SOCIAL_EVENT));
  }
}

export function subscribeSocial(listener) {
  if (typeof window === "undefined" || typeof listener !== "function") {
    return () => {};
  }
  const handler = () => listener();
  window.addEventListener(SOCIAL_EVENT, handler);
  return () => window.removeEventListener(SOCIAL_EVENT, handler);
}

// Master pool of all available user profiles
function getAllMockUsers() {
  const current = {
    ...currentUser,
    handle: currentUser.username || "@nrs",
    tasteMatch: 100,
  };
  const enrichedFriends = friendsList.map((f) => ({
    ...f,
    followsYou: f.followsYou ?? (f.id !== "f4"),
    followedByIds: f.followedByIds ?? (
      f.id === "f1" ? ["f2", "f3", "f5"] :
      f.id === "f2" ? ["f1", "f4", "f6"] :
      f.id === "f3" ? ["f1", "f5", "f8"] :
      ["f1", "f2"]
    ),
  }));
  return [current, ...enrichedFriends, ...COMMUNITY_USERS];
}

/**
 * Shared Supabase helper: hydrate real DB users + follows graph + visible library_items.
 * Supports both signed-in Supabase sessions and Guest Mode (`sbUser === null`).
 */
async function buildSupabaseUsersList(sbUser = null, filterQuery = "") {
  let profileQuery = supabase
    .from("profiles")
    .select(PUBLIC_PROFILE_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(30);

  if (sbUser?.id) {
    profileQuery = profileQuery.neq("id", sbUser.id);
  }

  const q = escapeIlikeLiteral(String(filterQuery || "").trim().replace(/^@/, ""));
  if (q) {
    profileQuery = profileQuery.or(`handle.ilike.%${q}%,display_name.ilike.%${q}%`);
  }

  const safeFollowsPromise = sbUser
    ? supabase.from("follows").select("follower_id, following_id, status").limit(1000)
    : Promise.resolve(
        supabase
          .from("follows")
          .select("follower_id, following_id, status")
          .eq("status", "accepted")
          .limit(1000)
      ).catch(() => ({ data: [] }));

  const [profilesRes, followsRes, myLib] = await Promise.all([
    profileQuery,
    safeFollowsPromise,
    getLibrary().catch(() => []),
  ]);

  if (profilesRes.error) {
    console.warn("[socialService] Supabase profiles query error:", profilesRes.error.message);
  }

  const state = readSocialState();
  const viewerId = sbUser?.id || "guest";
  const profileRows = Array.isArray(profilesRes.data) ? profilesRes.data : [];
  const rawFollows = Array.isArray(followsRes?.data) ? followsRes.data : [];

  const effectiveFollows = sbUser
    ? resolveEffectiveFollows(rawFollows, sbUser.id)
    : [
        ...rawFollows.map((row) => ({ ...row, status: row.status || "accepted" })),
        ...state.followingUserIds
          .filter((fid) => isUuid(fid))
          .map((fid) => ({ follower_id: viewerId, following_id: fid, status: "accepted" })),
      ];

  const acceptedFollows = effectiveFollows.filter((f) => f.status === "accepted");
  const myFollowingSet = new Set(
    acceptedFollows
      .filter((f) => f.follower_id === viewerId)
      .map((f) => f.following_id)
  );
  const myPendingSet = new Set(
    effectiveFollows
      .filter((f) => f.follower_id === viewerId && f.status === "pending")
      .map((f) => f.following_id)
  );
  const followersOfMeSet = new Set(
    acceptedFollows
      .filter((f) => f.following_id === viewerId)
      .map((f) => f.follower_id)
  );

  // Fetch library_items for visible real users (public OR accepted-followed; RLS also enforces privacy)
  const visibleIds = profileRows
    .filter((p) => !p.is_private || (sbUser && myFollowingSet.has(p.id)))
    .map((p) => p.id);

  const libByUser = new Map();
  if (visibleIds.length > 0) {
    try {
      const { data: libRows, error: libErr } = await supabase
        .from("library_items")
        .select("*")
        .in("user_id", visibleIds)
        .order("updated_at", { ascending: false })
        .limit(500);

      if (!libErr && Array.isArray(libRows)) {
        for (const r of libRows) {
          if (!libByUser.has(r.user_id)) libByUser.set(r.user_id, []);
          libByUser.get(r.user_id).push(mapDbRowToUiItem(r));
        }
      }
    } catch {
      // Guest anon sessions without public library grant skip silently
    }
  }

  const profileById = new Map(profileRows.map((p) => [p.id, p]));

  const realUsers = profileRows.map((row) => {
    const isFol = myFollowingSet.has(row.id);
    const isReq = !isFol && myPendingSet.has(row.id);
    const folYou = followersOfMeSet.has(row.id);
    const followersCount = acceptedFollows.filter((f) => f.following_id === row.id).length;
    const followingCount = acceptedFollows.filter((f) => f.follower_id === row.id).length;
    const followedByIds = acceptedFollows
      .filter((f) => f.following_id === row.id)
      .map((f) => f.follower_id);

    const mutualFriends = followedByIds
      .filter((fid) => myFollowingSet.has(fid) && fid !== viewerId)
      .map((fid) => profileById.get(fid))
      .filter(Boolean)
      .map((p) => {
        const name = p.display_name || p.handle || "Friend";
        return {
          id: p.id,
          name: name.split(" ")[0],
          fullName: name,
          handle: `@${String(p.handle || "").replace(/^@/, "")}`,
        };
      });

    const isPrivateLocked = Boolean(row.is_private && !isFol);
    const userLib = isPrivateLocked ? [] : (libByUser.get(row.id) || []);
    const cachedMatch = isPrivateLocked ? null : getCachedFriendTasteMatch(row.id);
    const tasteMatch = isPrivateLocked
      ? null
      : cachedMatch !== null
      ? cachedMatch
      : computeTasteMatchQuick(myLib, userLib);
    const sharedFavorites = isPrivateLocked ? [] : computeSharedTitles(myLib, userLib);

    return mapSupabaseProfileRow(
      row,
      sbUser,
      state,
      { followersCount, followingCount },
      {
        isFollowing: isFol,
        isRequested: isReq,
        followStatus: isFol ? "accepted" : isReq ? "pending" : null,
        followsYou: folYou,
        followedByIds,
        mutualFriends,
        library: userLib,
        sharedFavorites,
        sharedCount: sharedFavorites.length,
        tasteMatch,
      }
    );
  });

  return { realUsers, myFollowingSet };
}

function buildMockDirectoryList() {
  const state = readSocialState();
  const myFollowingSet = new Set(state.followingUserIds);
  const allUsers = getAllMockUsers().filter((u) => u.id !== currentUser.id);

  return allUsers.map((u) => {
    const isFol = myFollowingSet.has(u.id);
    const followsYou = Boolean(u.followsYou);
    const isMutual = isFol && followsYou;
    const followedByIds = Array.isArray(u.followedByIds) ? u.followedByIds : [];

    const mutualFriends = followedByIds
      .filter((id) => myFollowingSet.has(id))
      .map((id) => findUser(id))
      .filter(Boolean)
      .map((f) => ({
        id: f.id,
        name: f.name.split(" ")[0],
        fullName: f.name,
        handle: f.handle,
      }));

    const cachedMatch = getCachedFriendTasteMatch(u.id);
    return {
      ...u,
      tasteMatch: cachedMatch !== null ? cachedMatch : u.tasteMatch,
      isFollowing: isFol,
      followsYou,
      isMutual,
      followedByIds,
      mutualFriends,
    };
  });
}

/**
 * Fetch full social directory partitioned into following & suggested/mutuals.
 * Signed-in Supabase users see 100% real Postgres profiles & follows;
 * Guest Mode uses local seeded mock profiles.
 */
export async function getSocialDirectory() {
  const sbUser = getActiveSupabaseUser();
  if (sbUser) {
    try {
      const { realUsers } = await buildSupabaseUsersList(sbUser);
      return {
        following: realUsers.filter((u) => u.isFollowing),
        suggested: realUsers.filter((u) => !u.isFollowing),
        all: realUsers,
      };
    } catch (err) {
      console.warn("[socialService] Supabase directory error:", err?.message || err);
      return { following: [], suggested: [], all: [] };
    }
  }

  const directory = buildMockDirectoryList();
  try {
    const myLib = await getLibrary();
    if (Array.isArray(myLib) && myLib.length > 0) {
      directory.forEach((u) => {
        if (Array.isArray(u.library) && u.library.length > 0) {
          const shared = computeSharedTitles(myLib, u.library);
          u.sharedFavorites = shared;
          u.sharedCount = shared.length;
        }
      });
    }
  } catch {
    // ignore library load failures in guest directory
  }
  return {
    following: directory.filter((u) => u.isFollowing),
    suggested: directory.filter((u) => !u.isFollowing),
    all: directory,
  };
}

/**
 * Search community users by `@handle` or `display_name` (used by global `@` search & Friends search).
 * Signed-in Supabase users search real Postgres profiles; Guest Mode searches local mocks.
 */
export async function searchUsers(query = "") {
  const cleanQ = String(query || "").trim().replace(/^@/, "");
  const sbUser = getActiveSupabaseUser();

  if (sbUser) {
    try {
      const { realUsers } = await buildSupabaseUsersList(sbUser, cleanQ);
      return realUsers.slice(0, 20);
    } catch (err) {
      console.warn("[socialService] Supabase searchUsers error:", err?.message || err);
      return [];
    }
  }

  const qLower = cleanQ.toLowerCase();
  const mockAll = buildMockDirectoryList();
  if (!qLower) return mockAll.slice(0, 20);
  return mockAll
    .filter(
      (u) =>
        (u.name || "").toLowerCase().includes(qLower) ||
        (u.handle || "").toLowerCase().replace(/^@/, "").includes(qLower)
    )
    .slice(0, 20);
}

function normalizeIdentifier(idOrHandle) {
  if (!idOrHandle) return "";
  const cleaned = String(idOrHandle).trim().replace(/^@/, "").toLowerCase();
  return cleaned;
}

function findUser(idOrHandle) {
  const normalized = normalizeIdentifier(idOrHandle);
  const all = getAllMockUsers();
  return all.find(
    (u) =>
      u.id.toLowerCase() === normalized ||
      (u.handle && u.handle.replace(/^@/, "").toLowerCase() === normalized) ||
      (u.username && u.username.replace(/^@/, "").toLowerCase() === normalized)
  );
}

/**
 * Fetch profile with follower/following stats, follow relationship, and friend's library.
 */
export async function getProfile(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  const sessionUser = getSession()?.user;
  const state = readSocialState();

  const isOwnTarget =
    !idOrHandle ||
    idOrHandle === currentUser.id ||
    (!sbUser && Boolean(sessionUser?.isGuest) && normalizeIdentifier(idOrHandle) === "guest") ||
    (sbUser &&
      (idOrHandle === sbUser.id ||
        normalizeIdentifier(idOrHandle) === normalizeIdentifier(sbUser.username)));

  if (sbUser && isOwnTarget) {
    try {
      const [profRes, followsRes] = await Promise.all([
        supabase.from("profiles").select(PUBLIC_PROFILE_COLUMNS).eq("id", sbUser.id).maybeSingle(),
        supabase
          .from("follows")
          .select("follower_id, following_id, status")
          .or(`follower_id.eq.${sbUser.id},following_id.eq.${sbUser.id}`),
      ]);

      const effectiveFollows = resolveEffectiveFollows(followsRes.data || [], sbUser.id);
      const acceptedFollows = effectiveFollows.filter((f) => f.status === "accepted");
      const followersCount = acceptedFollows.filter((f) => f.following_id === sbUser.id).length;
      const followingCount = acceptedFollows.filter((f) => f.follower_id === sbUser.id).length;

      if (!profRes.error && profRes.data) {
        return mapSupabaseProfileRow(profRes.data, sbUser, state, {
          followersCount,
          followingCount,
        });
      }
      if (!profRes.error && !profRes.data) {
        const cleanHandle = (sbUser.username || "explorer").toLowerCase().replace(/[^a-z0-9_]/g, "");
        return mapSupabaseProfileRow(
          {
            id: sbUser.id,
            handle: cleanHandle.length >= 3 ? cleanHandle : `user_${sbUser.id.slice(0, 8)}`,
            display_name: sbUser.name || cleanHandle,
            avatar_url: sbUser.avatar || currentUser.avatar,
            banner_url: currentUser.banner,
            is_private: false,
            wrap_public: true,
          },
          sbUser,
          state,
          { followersCount, followingCount }
        );
      }
    } catch (err) {
      console.warn("[socialService] Supabase profile fetch fallback:", err?.message || err);
    }
  }

  // Real Supabase Friend Profile lookup (when signed in)
  if (sbUser && idOrHandle && !isOwnTarget) {
    try {
      let query = supabase.from("profiles").select(PUBLIC_PROFILE_COLUMNS);
      if (isUuid(idOrHandle)) {
        query = query.eq("id", idOrHandle);
      } else {
        query = query.ilike("handle", escapeIlikeLiteral(normalizeIdentifier(idOrHandle)));
      }
      const { data: row, error } = await query.maybeSingle();

      if (!error && row) {
        const viewerId = sbUser?.id || "guest";
        const safeFollowsPromise = sbUser
          ? supabase
              .from("follows")
              .select("follower_id, following_id, status")
              .or(`follower_id.eq.${row.id},following_id.eq.${row.id},follower_id.eq.${sbUser.id}`)
          : Promise.resolve(
              supabase
                .from("follows")
                .select("follower_id, following_id, status")
                .or(`follower_id.eq.${row.id},following_id.eq.${row.id}`)
                .eq("status", "accepted")
            ).catch(() => ({ data: [] }));

        const [followsRes, libRes, myLib] = await Promise.all([
          safeFollowsPromise,
          !row.is_private || (sbUser && row.id === sbUser.id) || (sbUser ? true : false)
            ? Promise.resolve(
                supabase
                  .from("library_items")
                  .select("*")
                  .eq("user_id", row.id)
                  .order("updated_at", { ascending: false })
              ).catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
          getLibrary().catch(() => []),
        ]);

        const rawFollows = Array.isArray(followsRes?.data) ? followsRes.data : [];
        const effectiveFollows = sbUser
          ? resolveEffectiveFollows(rawFollows, sbUser.id)
          : [
              ...rawFollows.map((r) => ({ ...r, status: r.status || "accepted" })),
              ...(state.followingUserIds.includes(row.id)
                ? [{ follower_id: viewerId, following_id: row.id, status: "accepted" }]
                : []),
            ];

        const acceptedFollows = effectiveFollows.filter((f) => f.status === "accepted");
        const isFol = acceptedFollows.some(
          (f) => f.follower_id === viewerId && f.following_id === row.id
        );
        const isReq = !isFol && effectiveFollows.some(
          (f) => f.follower_id === viewerId && f.following_id === row.id && f.status === "pending"
        );
        const folYou = acceptedFollows.some(
          (f) => f.follower_id === row.id && f.following_id === viewerId
        );
        const followersCount = acceptedFollows.filter((f) => f.following_id === row.id).length;
        const followingCount = acceptedFollows.filter((f) => f.follower_id === row.id).length;

        // RLS ensures private non-followed users return empty rows; reinforce client-side guard cleanly
        const canViewLib = !row.is_private || (sbUser && isFol) || (sbUser && row.id === sbUser.id);
        const mappedLib =
          canViewLib && Array.isArray(libRes?.data)
            ? libRes.data.map(mapDbRowToUiItem)
            : [];

        const cachedMatch = canViewLib ? getCachedFriendTasteMatch(row.id) : null;
        const tasteMatch = !canViewLib
          ? null
          : cachedMatch !== null
          ? cachedMatch
          : computeTasteMatchQuick(myLib, mappedLib);
        const sharedFavorites = canViewLib ? computeSharedTitles(myLib, mappedLib) : [];

        return mapSupabaseProfileRow(
          row,
          sbUser,
          state,
          { followersCount, followingCount },
          {
            isFollowing: isFol,
            isRequested: isReq,
            followStatus: isFol ? "accepted" : isReq ? "pending" : null,
            followsYou: folYou,
            library: mappedLib,
            sharedFavorites,
            sharedCount: sharedFavorites.length,
            tasteMatch,
          }
        );
      }
      return null;
    } catch (err) {
      console.warn("[socialService] Supabase friend profile fetch fallback:", err?.message || err);
      return null;
    }
  }

  const matchedMock = sbUser ? null : findUser(idOrHandle);
  if (sbUser && idOrHandle && !isOwnTarget) {
    return null;
  }
  const user =
    !sbUser && sessionUser?.isGuest && isOwnTarget
      ? {
          ...currentUser,
          name: sessionUser.name || currentUser.name,
          handle: currentUser.username,
          username: currentUser.username,
          isGuest: true,
        }
      : matchedMock || currentUser;
  const overrides = state.profileOverrides[currentUser.id] && isOwnTarget
    ? state.profileOverrides[currentUser.id]
    : state.profileOverrides[user.id] || {};

  const isCurrent = isOwnTarget || user.id === currentUser.id;
  const isFol = !isCurrent && state.followingUserIds.includes(user.id);
  const followsYou =
    !isCurrent &&
    (state.userFollowersOfMe
      ? state.userFollowersOfMe.includes(user.id)
      : ["f1", "f2", "f3", "f5"].includes(user.id));

  const followersCount =
    state.followerCountOverrides[user.id] !== undefined
      ? state.followerCountOverrides[user.id]
      : user.followersCount || 100;

  const followingCount =
    state.followingCountOverrides[user.id] !== undefined
      ? state.followingCountOverrides[user.id]
      : user.followingCount || (isCurrent ? state.followingUserIds.length : 50);

  const isPrivate =
    overrides.isPrivate !== undefined
      ? Boolean(overrides.isPrivate)
      : Boolean(user.isPrivate);

  const cachedMatch = getCachedFriendTasteMatch(user.id);
  const merged = {
    ...user,
    ...overrides,
    tasteMatch: cachedMatch !== null ? cachedMatch : overrides.tasteMatch ?? user.tasteMatch,
    isPrivate,
    followersCount,
    followingCount,
    isFollowing: isFol,
    followsYou,
    isOwnProfile: isCurrent,
  };
  if (merged.banner) {
    merged.banner = sanitizeImageUrl(merged.banner) || user.banner;
  }
  if (merged.avatar) {
    merged.avatar = sanitizeImageUrl(merged.avatar) || user.avatar;
  }
  return merged;
}

function resolveSupabaseTargetId(idOrHandle, sbUser) {
  if (!idOrHandle || idOrHandle === currentUser.id) return sbUser?.id || null;
  if (isUuid(idOrHandle)) return idOrHandle;
  return null;
}

/**
 * Fetch mutual followers for a user (users who follow the target AND whom you follow).
 */
export async function getMutualFollowers(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  const targetUuid = sbUser ? resolveSupabaseTargetId(idOrHandle, sbUser) : null;

  if (sbUser && targetUuid) {
    try {
      const { data: followsRows } = await supabase
        .from("follows")
        .select("follower_id, following_id, status")
        .or(
          sbUser
            ? `following_id.eq.${targetUuid},follower_id.eq.${sbUser.id}`
            : `following_id.eq.${targetUuid}`
        );

      const viewerId = sbUser?.id || "guest";
      const state = readSocialState();
      const rawFollows = Array.isArray(followsRows) ? followsRows : [];
      const effective = sbUser
        ? resolveEffectiveFollows(rawFollows, sbUser.id).filter((f) => f.status === "accepted")
        : [
            ...rawFollows.filter((f) => (f.status || "accepted") === "accepted"),
            ...state.followingUserIds
              .filter((fid) => isUuid(fid))
              .map((fid) => ({ follower_id: viewerId, following_id: fid, status: "accepted" })),
          ];
      const myFollowingSet = new Set(
        effective.filter((f) => f.follower_id === viewerId).map((f) => f.following_id)
      );
      const mutualIds = effective
        .filter((f) => f.following_id === targetUuid && myFollowingSet.has(f.follower_id) && f.follower_id !== viewerId)
        .map((f) => f.follower_id);

      if (mutualIds.length === 0) return [];
      const { data: profiles } = await supabase
        .from("profiles")
        .select(PUBLIC_PROFILE_COLUMNS)
        .in("id", mutualIds);

      return (profiles || []).map((p) => ({
        id: p.id,
        name: p.display_name || p.handle,
        handle: `@${String(p.handle || "").replace(/^@/, "")}`,
        avatar: sanitizeImageUrl(p.avatar_url) || currentUser.avatar,
        tasteMatch: 85,
        archetype: p.archetype || "Film Explorer",
        isFollowing: true,
        isOwnProfile: Boolean(sbUser && p.id === sbUser.id),
      }));
    } catch (err) {
      console.warn("[socialService] getMutualFollowers error:", err?.message || err);
      return [];
    }
  }

  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return [];

  const state = readSocialState();
  const myFollowingIds = new Set(state.followingUserIds);

  const targetFollowers = await getFollowers(user.id);

  // Mutuals: users following the target whom the current user also follows
  return targetFollowers.filter(
    (f) => myFollowingIds.has(f.id) && f.id !== currentUser.id
  );
}

/**
 * Check if the logged-in user follows this user.
 */
export async function isFollowing(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  const targetUuid = sbUser ? resolveSupabaseTargetId(idOrHandle, sbUser) : null;

  if (sbUser && targetUuid) {
    if (targetUuid === sbUser.id) return false;
    if (sbFollowOverrides.has(targetUuid)) {
      return sbFollowOverrides.get(targetUuid) === "accepted";
    }
    const { data } = await supabase
      .from("follows")
      .select("following_id, status")
      .eq("follower_id", sbUser.id)
      .eq("following_id", targetUuid)
      .maybeSingle();
    return Boolean(data && (data.status || "accepted") === "accepted");
  }

  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return false;
  const state = readSocialState();
  return state.followingUserIds.includes(user.id);
}

async function fetchProfilesForIds(ids, sbUser, myFollowingSet) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const { data: profiles } = await supabase
    .from("profiles")
    .select(PUBLIC_PROFILE_COLUMNS)
    .in("id", ids);
  return (profiles || []).map((p) => ({
    id: p.id,
    name: p.display_name || p.handle,
    handle: `@${String(p.handle || "").replace(/^@/, "")}`,
    avatar: sanitizeImageUrl(p.avatar_url) || currentUser.avatar,
    tasteMatch: 84,
    archetype: p.archetype || "Film Explorer",
    isFollowing: myFollowingSet.has(p.id),
    isOwnProfile: Boolean(sbUser && p.id === sbUser.id),
  }));
}

/**
 * Fetch followers list for a user.
 */
export async function getFollowers(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  const targetUuid = sbUser ? resolveSupabaseTargetId(idOrHandle, sbUser) : null;

  if (sbUser && targetUuid) {
    try {
      const { data: followsRows } = await supabase
        .from("follows")
        .select("follower_id, following_id, status")
        .or(
          sbUser
            ? `following_id.eq.${targetUuid},follower_id.eq.${sbUser.id}`
            : `following_id.eq.${targetUuid}`
        );

      const viewerId = sbUser?.id || "guest";
      const state = readSocialState();
      const rawFollows = Array.isArray(followsRows) ? followsRows : [];
      const effective = sbUser
        ? resolveEffectiveFollows(rawFollows, sbUser.id).filter((f) => f.status === "accepted")
        : rawFollows.filter((f) => (f.status || "accepted") === "accepted");
      const followerIds = effective
        .filter((f) => f.following_id === targetUuid)
        .map((f) => f.follower_id);
      const myFollowingSet = new Set(
        sbUser
          ? effective.filter((f) => f.follower_id === viewerId).map((f) => f.following_id)
          : state.followingUserIds.filter((fid) => isUuid(fid))
      );
      return await fetchProfilesForIds(followerIds, sbUser, myFollowingSet);
    } catch (err) {
      console.warn("[socialService] getFollowers error:", err?.message || err);
      return [];
    }
  }

  const user = findUser(idOrHandle) || currentUser;
  const state = readSocialState();
  const allUsers = getAllMockUsers();

  // If viewing own profile, followers are friends + community members
  const candidateFollowers = allUsers.filter((u) => u.id !== user.id);

  return candidateFollowers.map((f) => {
    const isFollowedByMe = state.followingUserIds.includes(f.id);
    return {
      id: f.id,
      name: f.name,
      handle: f.handle || f.username,
      avatar: f.avatar,
      tasteMatch: f.tasteMatch ?? 85,
      archetype: f.archetype,
      isFollowing: isFollowedByMe,
      isOwnProfile: f.id === currentUser.id,
    };
  });
}

/**
 * Fetch following list for a user.
 */
export async function getFollowing(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  const targetUuid = sbUser ? resolveSupabaseTargetId(idOrHandle, sbUser) : null;

  if (sbUser && targetUuid) {
    try {
      const { data: followsRows } = await supabase
        .from("follows")
        .select("follower_id, following_id, status")
        .or(
          sbUser
            ? `follower_id.eq.${targetUuid},follower_id.eq.${sbUser.id}`
            : `follower_id.eq.${targetUuid}`
        );

      const viewerId = sbUser?.id || "guest";
      const rawFollows = Array.isArray(followsRows) ? followsRows : [];
      const effective = sbUser
        ? resolveEffectiveFollows(rawFollows, sbUser.id).filter((f) => f.status === "accepted")
        : rawFollows.filter((f) => (f.status || "accepted") === "accepted");
      const followingIds = effective
        .filter((f) => f.follower_id === targetUuid)
        .map((f) => f.following_id);
      const myFollowingSet = new Set(
        sbUser
          ? effective.filter((f) => f.follower_id === viewerId).map((f) => f.following_id)
          : guestFollowingIds
      );
      return await fetchProfilesForIds(followingIds, sbUser, myFollowingSet);
    } catch (err) {
      console.warn("[socialService] getFollowing error:", err?.message || err);
      return [];
    }
  }

  const user = findUser(idOrHandle) || currentUser;
  const state = readSocialState();
  const allUsers = getAllMockUsers();

  let candidateFollowing;
  if (user.id === currentUser.id) {
    candidateFollowing = allUsers.filter((u) => state.followingUserIds.includes(u.id));
  } else {
    candidateFollowing = allUsers.filter((u) => u.id !== user.id).slice(0, 4);
  }

  return candidateFollowing.map((f) => {
    const isFollowedByMe = state.followingUserIds.includes(f.id);
    return {
      id: f.id,
      name: f.name,
      handle: f.handle || f.username,
      avatar: f.avatar,
      tasteMatch: f.tasteMatch ?? 85,
      archetype: f.archetype,
      isFollowing: isFollowedByMe,
      isOwnProfile: f.id === currentUser.id,
    };
  });
}

/**
 * Follow a user by ID or handle (optimistic UI + Postgres `follows` insert when signed in).
 * Private accounts create a `'pending'` follow request; public accounts insert `'accepted'`.
 */
export async function followUser(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  if (sbUser) {
    let targetUuid = isUuid(idOrHandle) ? idOrHandle : null;
    let isTargetPrivate = null;

    if (!targetUuid && idOrHandle) {
      const { data: row } = await supabase
        .from("profiles")
        .select("id, is_private")
        .ilike("handle", escapeIlikeLiteral(normalizeIdentifier(idOrHandle)))
        .maybeSingle();
      if (row?.id) {
        targetUuid = row.id;
        isTargetPrivate = Boolean(row.is_private);
      }
    }

    if (!targetUuid) return null;

    if (sbUser) {
      if (targetUuid === sbUser.id) return null;

      if (isTargetPrivate === null) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("is_private")
          .eq("id", targetUuid)
          .maybeSingle();
        isTargetPrivate = Boolean(prof?.is_private);
      }

      const followStatus = isTargetPrivate ? "pending" : "accepted";
      sbFollowOverrides.set(targetUuid, followStatus);
      emitSocialUpdate();

      const { error } = await supabase.from("follows").insert({
        follower_id: sbUser.id,
        following_id: targetUuid,
        status: followStatus,
      });

      if (error && error.code !== "23505") {
        console.warn("[socialService] Supabase follow insert failed:", error.message);
        sbFollowOverrides.delete(targetUuid);
        emitSocialUpdate();
        return null;
      }

      emitSocialUpdate();
      return {
        userId: targetUuid,
        isFollowing: followStatus === "accepted",
        isRequested: followStatus === "pending",
        followStatus,
      };
    }

    // Guest Mode local follow tracking for real Supabase accounts
    const state = readSocialState();
    if (!state.followingUserIds.includes(targetUuid)) {
      state.followingUserIds.push(targetUuid);
      writeSocialState(state);
    }
    return {
      userId: targetUuid,
      isFollowing: true,
      isRequested: false,
      followStatus: "accepted",
    };
  }

  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return null;

  const state = readSocialState();
  if (!state.followingUserIds.includes(user.id)) {
    state.followingUserIds.push(user.id);

    const curFollowers = state.followerCountOverrides[user.id] ?? (user.followersCount || 100);
    state.followerCountOverrides[user.id] = curFollowers + 1;

    const curFollowing = state.followingCountOverrides[currentUser.id] ?? 94;
    state.followingCountOverrides[currentUser.id] = curFollowing + 1;

    writeSocialState(state);
  }

  return {
    userId: user.id,
    isFollowing: true,
    isRequested: false,
    followStatus: "accepted",
    followersCount: state.followerCountOverrides[user.id],
    followingCount: state.followingCountOverrides[currentUser.id],
  };
}

/**
 * Unfollow a user or cancel a pending follow request.
 */
export async function unfollowUser(idOrHandle) {
  const sbUser = getActiveSupabaseUser();
  if (sbUser) {
    let targetUuid = isUuid(idOrHandle) ? idOrHandle : null;
    if (!targetUuid && idOrHandle) {
      const { data: row } = await supabase
        .from("profiles")
        .select("id")
        .ilike("handle", escapeIlikeLiteral(normalizeIdentifier(idOrHandle)))
        .maybeSingle();
      if (row?.id) targetUuid = row.id;
    }

    if (!targetUuid) return null;

    if (sbUser) {
      if (targetUuid === sbUser.id) return null;
      sbFollowOverrides.set(targetUuid, null);
      emitSocialUpdate();

      const { error } = await supabase
        .from("follows")
        .delete()
        .eq("follower_id", sbUser.id)
        .eq("following_id", targetUuid);

      if (error) {
        console.warn("[socialService] Supabase unfollow delete failed:", error.message);
        sbFollowOverrides.delete(targetUuid);
        emitSocialUpdate();
        return null;
      }

      emitSocialUpdate();
      return { userId: targetUuid, isFollowing: false, isRequested: false, followStatus: null };
    }

    // Guest Mode local unfollow for real Supabase accounts
    const state = readSocialState();
    const idx = state.followingUserIds.indexOf(targetUuid);
    if (idx >= 0) {
      state.followingUserIds.splice(idx, 1);
      writeSocialState(state);
    }
    return {
      userId: targetUuid,
      isFollowing: false,
      isRequested: false,
      followStatus: null,
    };
  }

  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return null;

  const state = readSocialState();
  const idx = state.followingUserIds.indexOf(user.id);
  if (idx >= 0) {
    state.followingUserIds.splice(idx, 1);

    const curFollowers = state.followerCountOverrides[user.id] ?? (user.followersCount || 100);
    state.followerCountOverrides[user.id] = Math.max(0, curFollowers - 1);

    const curFollowing = state.followingCountOverrides[currentUser.id] ?? 94;
    state.followingCountOverrides[currentUser.id] = Math.max(0, curFollowing - 1);

    writeSocialState(state);
  }

  return {
    userId: user.id,
    isFollowing: false,
    isRequested: false,
    followStatus: null,
    followersCount: state.followerCountOverrides[user.id],
    followingCount: state.followingCountOverrides[currentUser.id],
  };
}

/**
 * Fetch incoming pending follow requests for the signed-in user (`following_id === user.id && status === 'pending'`).
 */
export async function getIncomingFollowRequests() {
  const sbUser = getActiveSupabaseUser();
  if (!sbUser) return [];

  try {
    const { data: pendingRows, error } = await supabase
      .from("follows")
      .select("follower_id, created_at")
      .eq("following_id", sbUser.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error || !Array.isArray(pendingRows) || pendingRows.length === 0) {
      return [];
    }

    const requesterIds = pendingRows.map((r) => r.follower_id);
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, handle, display_name, avatar_url, archetype")
      .in("id", requesterIds);

    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
    return pendingRows
      .filter((r) => profileMap.has(r.follower_id))
      .map((r) => {
        const p = profileMap.get(r.follower_id);
        const cleanHandle = String(p.handle || "").replace(/^@/, "");
        return {
          id: p.id,
          name: p.display_name || cleanHandle,
          handle: `@${cleanHandle}`,
          avatar: sanitizeImageUrl(p.avatar_url) || currentUser.avatar,
          archetype: p.archetype || "",
        };
      });
  } catch (err) {
    console.warn("[socialService] getIncomingFollowRequests error:", err?.message || err);
    return [];
  }
}

export async function acceptFollowRequest(requesterId) {
  const sbUser = getActiveSupabaseUser();
  if (!sbUser || !requesterId) return false;
  const { error } = await supabase
    .from("follows")
    .update({ status: "accepted" })
    .eq("follower_id", requesterId)
    .eq("following_id", sbUser.id)
    .eq("status", "pending");

  if (error) {
    console.warn("[socialService] acceptFollowRequest error:", error.message);
    return false;
  }
  emitSocialUpdate();
  return true;
}

export async function declineFollowRequest(requesterId) {
  const sbUser = getActiveSupabaseUser();
  if (!sbUser || !requesterId) return false;
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", requesterId)
    .eq("following_id", sbUser.id)
    .eq("status", "pending");

  if (error) {
    console.warn("[socialService] declineFollowRequest error:", error.message);
    return false;
  }
  emitSocialUpdate();
  return true;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        const safe = sanitizeImageUrl(reader.result);
        if (safe) resolve(safe);
        else reject(new Error("Invalid image format."));
      } else {
        reject(new Error("Failed to read file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode selected image."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== "function") {
      resolve(null);
      return;
    }
    canvas.toBlob((b) => resolve(b), mime, quality);
  });
}

async function optimizeProfileImage(file, kind = "banner") {
  if (file.type === "image/gif" && file.size <= 2 * 1024 * 1024) {
    const dataUrl = await blobToDataUrl(file);
    return { blob: file, mime: "image/gif", ext: "gif", dataUrl };
  }

  const maxW = kind === "avatar" ? 512 : 1600;
  const maxH = kind === "avatar" ? 512 : 720;

  let source = null;
  let srcW = 0;
  let srcH = 0;
  let cleanup = () => {};

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      srcW = bitmap.width;
      srcH = bitmap.height;
      cleanup = () => bitmap.close?.();
    } catch {
      source = null;
    }
  }

  if (!source) {
    const img = await loadImageElement(file);
    source = img;
    srcW = img.naturalWidth || img.width;
    srcH = img.naturalHeight || img.height;
  }

  try {
    const scale = Math.min(1, maxW / Math.max(1, srcW), maxH / Math.max(1, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const dataUrl = await blobToDataUrl(file);
      return { blob: file, mime: file.type || "image/jpeg", ext: "jpg", dataUrl };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, dstW, dstH);

    let blob = await canvasToBlob(canvas, "image/webp", 0.85);
    let mime = "image/webp";
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", 0.86);
      mime = "image/jpeg";
      ext = "jpg";
    }
    if (!blob) {
      const dataUrl = await blobToDataUrl(file);
      return { blob: file, mime: file.type || "image/jpeg", ext: "jpg", dataUrl };
    }

    const dataUrl = await blobToDataUrl(blob);
    return { blob, mime, ext, dataUrl };
  } finally {
    cleanup();
  }
}

/**
 * Update current user's profile info (Bio, Archetype, Name, Avatar, Banner).
 */
export async function updateProfile(updates = {}) {
  const sanitizedUpdates = { ...updates };
  if (Object.prototype.hasOwnProperty.call(sanitizedUpdates, "banner")) {
    if (sanitizedUpdates.banner === "" || sanitizedUpdates.banner === null) {
      sanitizedUpdates.banner = "";
    } else {
      const safe = sanitizeImageUrl(sanitizedUpdates.banner);
      if (safe) sanitizedUpdates.banner = safe;
      else delete sanitizedUpdates.banner;
    }
  }
  if (Object.prototype.hasOwnProperty.call(sanitizedUpdates, "banner_url")) {
    if (sanitizedUpdates.banner_url === "" || sanitizedUpdates.banner_url === null) {
      sanitizedUpdates.banner_url = "";
    } else {
      const safe = sanitizeImageUrl(sanitizedUpdates.banner_url);
      if (safe) sanitizedUpdates.banner_url = safe;
      else delete sanitizedUpdates.banner_url;
    }
  }
  if (Object.prototype.hasOwnProperty.call(sanitizedUpdates, "avatar")) {
    if (sanitizedUpdates.avatar === "" || sanitizedUpdates.avatar === null) {
      sanitizedUpdates.avatar = "";
    } else {
      const safe = sanitizeImageUrl(sanitizedUpdates.avatar);
      if (safe) sanitizedUpdates.avatar = safe;
      else delete sanitizedUpdates.avatar;
    }
  }
  if (Object.prototype.hasOwnProperty.call(sanitizedUpdates, "avatar_url")) {
    if (sanitizedUpdates.avatar_url === "" || sanitizedUpdates.avatar_url === null) {
      sanitizedUpdates.avatar_url = "";
    } else {
      const safe = sanitizeImageUrl(sanitizedUpdates.avatar_url);
      if (safe) sanitizedUpdates.avatar_url = safe;
      else delete sanitizedUpdates.avatar_url;
    }
  }

  const sbUser = getActiveSupabaseUser();
  if (sbUser) {
    const dbUpdates = {
      updated_at: new Date().toISOString(),
    };

    if (sanitizedUpdates.name !== undefined || sanitizedUpdates.display_name !== undefined) {
      dbUpdates.display_name = String(sanitizedUpdates.name ?? sanitizedUpdates.display_name ?? "").trim();
    }
    if (sanitizedUpdates.handle !== undefined || sanitizedUpdates.username !== undefined) {
      const cleanHandle = String(sanitizedUpdates.handle ?? sanitizedUpdates.username ?? "")
        .toLowerCase()
        .replace(/^@/, "")
        .replace(/[^a-z0-9_]/g, "");
      if (cleanHandle.length < 3) {
        throw new Error("Handle must be at least 3 characters.");
      }
      dbUpdates.handle = cleanHandle;
    }
    if (sanitizedUpdates.bio !== undefined) dbUpdates.bio = sanitizedUpdates.bio;
    if (sanitizedUpdates.archetype !== undefined) dbUpdates.archetype = sanitizedUpdates.archetype;
    if (sanitizedUpdates.primaryMedium !== undefined || sanitizedUpdates.primary_medium !== undefined) {
      dbUpdates.primary_medium = sanitizedUpdates.primaryMedium ?? sanitizedUpdates.primary_medium;
    }
    if (sanitizedUpdates.avatar !== undefined || sanitizedUpdates.avatar_url !== undefined) {
      const val = sanitizedUpdates.avatar ?? sanitizedUpdates.avatar_url;
      dbUpdates.avatar_url = val || null;
    }
    if (sanitizedUpdates.banner !== undefined || sanitizedUpdates.banner_url !== undefined) {
      const val = sanitizedUpdates.banner ?? sanitizedUpdates.banner_url;
      dbUpdates.banner_url = val || null;
    }
    if (sanitizedUpdates.isPrivate !== undefined || sanitizedUpdates.is_private !== undefined) {
      dbUpdates.is_private = Boolean(sanitizedUpdates.isPrivate ?? sanitizedUpdates.is_private);
    }
    if (sanitizedUpdates.wrapPublic !== undefined || sanitizedUpdates.wrap_public !== undefined) {
      dbUpdates.wrap_public = Boolean(sanitizedUpdates.wrapPublic ?? sanitizedUpdates.wrap_public);
    }
    if (sanitizedUpdates.pinnedMediaIds !== undefined || sanitizedUpdates.pinned_media_ids !== undefined) {
      const ids = sanitizedUpdates.pinnedMediaIds ?? sanitizedUpdates.pinned_media_ids;
      if (Array.isArray(ids)) {
        dbUpdates.pinned_media_ids = ids.slice(0, 3);
      }
    }

    const { data, error } = await supabase
      .from("profiles")
      .update(dbUpdates)
      .eq("id", sbUser.id)
      .select(PUBLIC_PROFILE_COLUMNS)
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        throw new Error("That @handle is already taken.");
      }
      throw new Error(error.message || "Failed to update profile.");
    }

    let finalRow = data;
    if (!finalRow) {
      const fallbackHandle =
        dbUpdates.handle ||
        (sbUser.username || `user_${sbUser.id.slice(0, 8)}`)
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, "");
      const { data: upserted, error: upsertErr } = await supabase
        .from("profiles")
        .upsert(
          {
            id: sbUser.id,
            handle: fallbackHandle.length >= 3 ? fallbackHandle : `user_${sbUser.id.slice(0, 8)}`,
            ...dbUpdates,
          },
          { onConflict: "id" }
        )
        .select(PUBLIC_PROFILE_COLUMNS)
        .single();
      if (upsertErr) {
        if (upsertErr.code === "23505") {
          throw new Error("That @handle is already taken.");
        }
        throw new Error(upsertErr.message || "Failed to save profile.");
      }
      finalRow = upserted;
    }

    emitSocialUpdate();
    return mapSupabaseProfileRow(finalRow, sbUser, readSocialState());
  }

  // Guest Mode local profile override
  const guestOverrides = { ...sanitizedUpdates };
  if (guestOverrides.avatar_url !== undefined) {
    guestOverrides.avatar = guestOverrides.avatar_url;
    delete guestOverrides.avatar_url;
  }
  if (guestOverrides.banner_url !== undefined) {
    guestOverrides.banner = guestOverrides.banner_url;
    delete guestOverrides.banner_url;
  }
  if (guestOverrides.handle !== undefined || guestOverrides.username !== undefined) {
    const cleanHandle = String(guestOverrides.handle ?? guestOverrides.username ?? "")
      .toLowerCase()
      .replace(/^@/, "")
      .replace(/[^a-z0-9_]/g, "");
    if (cleanHandle.length < 3) {
      throw new Error("Handle must be at least 3 characters.");
    }
    guestOverrides.handle = `@${cleanHandle}`;
    guestOverrides.username = `@${cleanHandle}`;
  }

  const state = readSocialState();
  state.profileOverrides[currentUser.id] = {
    ...state.profileOverrides[currentUser.id],
    ...guestOverrides,
    updatedAt: new Date().toISOString(),
  };
  writeSocialState(state, { throwOnError: true });
  return getProfile();
}

/**
 * Validate, optimize, and upload local avatar or cover banner.
 * Uses Supabase Storage (`profile-media` bucket) when signed in (with compact data-URL fallback),
 * and persists compressed local data URLs directly for Guest Mode.
 */
export async function uploadProfileMedia(file, kind = "banner") {
  if (!file) throw new Error("No file selected.");

  const safeKind = kind === "avatar" ? "avatar" : "banner";
  const isValidImage =
    Boolean(file.type) &&
    file.type.startsWith("image/") &&
    file.type !== "image/svg+xml";
  const MAX_RAW_SIZE = 15 * 1024 * 1024; // 15 MB pre-compression

  if (!isValidImage) {
    throw new Error("Please upload a valid image file (JPEG, PNG, WebP, or GIF).");
  }
  if (file.size > MAX_RAW_SIZE) {
    throw new Error("Image must be 15 MB or smaller.");
  }

  const { blob, mime, ext, dataUrl } = await optimizeProfileImage(file, safeKind);

  const sbUser = getActiveSupabaseUser();
  if (sbUser) {
    const storagePath = `${sbUser.id}/${safeKind}-${Date.now()}.${ext}`;
    try {
      const { data, error } = await supabase.storage
        .from("profile-media")
        .upload(storagePath, blob, {
          cacheControl: "3600",
          upsert: false,
          contentType: mime,
        });

      if (!error && data?.path) {
        const { data: pub } = supabase.storage
          .from("profile-media")
          .getPublicUrl(data.path);

        const publicUrl = sanitizeImageUrl(pub?.publicUrl);
        if (publicUrl) {
          await updateProfile(
            safeKind === "avatar" ? { avatar_url: publicUrl } : { banner_url: publicUrl }
          );
          return publicUrl;
        }
      } else if (error) {
        console.warn("[socialService] Storage upload fallback:", error.message);
      }
    } catch (storageErr) {
      console.warn("[socialService] Storage upload failed, falling back to inline:", storageErr?.message || storageErr);
    }

    // Resilient fallback if `profile-media` bucket isn't provisioned yet
    await updateProfile(
      safeKind === "avatar" ? { avatar_url: dataUrl } : { banner_url: dataUrl }
    );
    return dataUrl;
  }

  // Guest Mode: persist compressed data URL directly so custom banner & pfp stick immediately
  await updateProfile(safeKind === "avatar" ? { avatar: dataUrl } : { banner: dataUrl });
  return dataUrl;
}

/**
 * Update account privacy (Public vs Private profile).
 */
export async function setAccountPrivacy(isPrivate) {
  return updateProfile({ isPrivate: Boolean(isPrivate) });
}

/**
 * Clear social storage state (used during account deletion / logout).
 */
export function clearSocialState() {
  sbFollowOverrides.clear();
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(SOCIAL_STORAGE_KEY);
    } catch {
      // ignore
    }
    emitSocialUpdate();
  }
}

/**
 * Group high-rated (`>= 4.0`) or completed logs from a list of users by `media_key`
 * (falling back to normalized title) so shared titles appear once with all friends stacked.
 */
export function buildCircleItemsFromUsers(users, { limit = 6 } = {}) {
  const grouped = new Map();

  (Array.isArray(users) ? users : []).forEach((friend) => {
    if (!friend) return;
    const friendFirstName = friend.name ? friend.name.split(" ")[0] : "Friend";
    const friendAvatar = friend.avatar;
    const seenInFriend = new Set();

    const candidates = [
      ...(Array.isArray(friend.library) ? friend.library : []),
      ...(Array.isArray(friend.favorites) ? friend.favorites : []),
      ...(Array.isArray(friend.sharedFavorites) ? friend.sharedFavorites : []),
    ];

    candidates.forEach((media) => {
      if (!media || !media.title) return;
      const rawRating =
        media.rating !== null && media.rating !== undefined
          ? Number(media.rating)
          : Number(media.userRating || media.friendRating || 0);
      const isCompleted = String(media.status || "").toLowerCase() === "completed";

      if (friend.isRealUser) {
        if (rawRating < 4.0 && !isCompleted) return;
      } else if (rawRating < 4.5 && !isCompleted) {
        return;
      }

      const normalizedTitle = String(media.title).trim().toLowerCase();
      if (!normalizedTitle || seenInFriend.has(normalizedTitle)) return;
      seenInFriend.add(normalizedTitle);

      const mediaKey =
        media.mediaKey ||
        media.media_key ||
        computeMediaKey(media) ||
        `title:${normalizedTitle}`;

      const effectiveRating =
        rawRating > 0 ? rawRating : friend.isRealUser ? null : 4.5;
      const friendEntry = {
        id: friend.id,
        name: friendFirstName,
        avatar: friendAvatar,
        rating: effectiveRating,
        updatedAt: media.updatedAt || null,
      };

      const existing = grouped.get(normalizedTitle);
      if (!existing) {
        grouped.set(normalizedTitle, {
          ...media,
          mediaKey,
          friendName: friendFirstName,
          friendAvatar,
          friendRating: effectiveRating,
          friends: [friendEntry],
        });
        return;
      }

      if (!existing.friends.some((f) => f.id === friend.id)) {
        existing.friends.push(friendEntry);
      }
      if (effectiveRating != null) {
        existing.friendRating =
          existing.friendRating != null
            ? Math.max(existing.friendRating, effectiveRating)
            : effectiveRating;
      }
      const prevTs = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      const nextTs = media.updatedAt ? new Date(media.updatedAt).getTime() : 0;
      if (nextTs > prevTs) {
        existing.updatedAt = media.updatedAt;
      }
    });
  });

  const list = Array.from(grouped.values()).map((entry) => ({
    ...entry,
    friends: [...entry.friends].sort((a, b) => (b.rating || 0) - (a.rating || 0)),
  }));

  list.sort((a, b) => {
    const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    if (tB !== tA) return tB - tA;
    if ((b.friends?.length || 0) !== (a.friends?.length || 0)) {
      return (b.friends?.length || 0) - (a.friends?.length || 0);
    }
    return (b.friendRating || 0) - (a.friendRating || 0);
  });

  return list.slice(0, limit);
}

/**
 * Fetch "From Your Circle" high-rated (`>= 4.0`) or recently completed items from followed users.
 */
export async function getCircleFeedItems(limit = 10) {
  const sbUser = getActiveSupabaseUser();
  const dir = await getSocialDirectory();
  const followed = sbUser
    ? dir?.following || []
    : dir?.following && dir.following.length > 0
    ? dir.following
    : dir?.all || [];

  return buildCircleItemsFromUsers(followed, { limit });
}

/**
 * Find friends who have watched/logged or favorited a media title.
 * Queries `library_items` of followed users (and public real accounts in Guest Mode) when Supabase is configured.
 *
 * @param {string|object} mediaItem Media title string or candidate media object
 * @returns {Promise<Array<{ id: string, name: string, handle: string, avatar: string, rating: number|null }>>}
 */
export async function getWatchedByFriends(mediaItem) {
  if (!mediaItem) return [];

  const title = (
    typeof mediaItem === "string" ? mediaItem : mediaItem.title || ""
  ).toLowerCase().trim();

  const sbUser = getActiveSupabaseUser();
  if (sbUser) {
    try {
      const targetKey =
        typeof mediaItem === "object" ? computeMediaKey(mediaItem) : "";

      const { data: followRows } = await supabase
        .from("follows")
        .select("following_id, status")
        .eq("follower_id", sbUser.id);

      const effective = resolveEffectiveFollows(
        (followRows || []).map((r) => ({
          follower_id: sbUser.id,
          following_id: r.following_id,
          status: r.status || "accepted",
        })),
        sbUser.id
      );
      const followingIds = effective
        .filter((f) => f.follower_id === sbUser.id && f.status === "accepted")
        .map((f) => f.following_id);

      if (followingIds.length > 0) {
        let libQuery = supabase
          .from("library_items")
          .select("user_id, media_key, title, rating, status")
          .in("user_id", followingIds);

        if (targetKey && title) {
          libQuery = libQuery.or(`media_key.eq.${targetKey},title.ilike.%${title.replace(/[%_]/g, "")}%`);
        } else if (targetKey) {
          libQuery = libQuery.eq("media_key", targetKey);
        } else if (title) {
          libQuery = libQuery.ilike("title", `%${title.replace(/[%_]/g, "")}%`);
        }

        const { data: matchedRows } = await libQuery.limit(20);
        if (Array.isArray(matchedRows) && matchedRows.length > 0) {
          const userIds = Array.from(new Set(matchedRows.map((r) => r.user_id)));
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id, handle, display_name, avatar_url")
            .in("id", userIds);

          const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
          return matchedRows
            .filter((r) => profileMap.has(r.user_id))
            .map((r) => {
              const p = profileMap.get(r.user_id);
              const handleClean = String(p.handle || "").replace(/^@/, "");
              return {
                id: p.id,
                name: p.display_name || handleClean,
                handle: `@${handleClean}`,
                avatar: sanitizeImageUrl(p.avatar_url) || currentUser.avatar,
                rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
              };
            });
        }
        return [];
      }
      return [];
    } catch (err) {
      console.warn("[socialService] Supabase getWatchedByFriends error:", err?.message || err);
      return [];
    }
  }

  const targetGenres = (
    typeof mediaItem === "object" && mediaItem !== null
      ? Array.isArray(mediaItem.genres)
        ? mediaItem.genres
        : typeof mediaItem.genre === "string"
        ? [mediaItem.genre]
        : []
      : []
  ).map((g) => String(g).toLowerCase().trim());

  const allUsers = getAllMockUsers().filter((u) => u.id !== currentUser.id);
  const watchedFriends = [];
  const seenIds = new Set();

  // 1. Pass 1: Direct title match in library, favorites, sharedFavorites
  for (const user of allUsers) {
    if (seenIds.has(user.id)) continue;

    const candidates = [
      ...(Array.isArray(user.library) ? user.library : []),
      ...(Array.isArray(user.favorites) ? user.favorites : []),
      ...(Array.isArray(user.sharedFavorites) ? user.sharedFavorites : []),
    ];

    const matchedMedia = candidates.find((m) => {
      if (!m || !m.title) return false;
      const mTitle = m.title.toLowerCase().trim();
      return (
        mTitle === title ||
        (title.length >= 4 && (mTitle.includes(title) || title.includes(mTitle)))
      );
    });

    if (matchedMedia) {
      seenIds.add(user.id);
      watchedFriends.push({
        id: user.id,
        name: user.name,
        handle: user.handle || `@${user.name.split(" ")[0].toLowerCase()}`,
        avatar: user.avatar,
        rating: Number(matchedMedia.rating || 4.8),
      });
    }
  }

  // 2. Pass 2: If fewer than 3 friends matched directly, match by overlapping genre
  if (watchedFriends.length < 3 && targetGenres.length > 0) {
    for (const user of allUsers) {
      if (seenIds.has(user.id)) continue;

      const userGenres = [
        ...(Array.isArray(user.topGenres) ? user.topGenres : []),
        ...(Array.isArray(user.tasteDNA) ? user.tasteDNA.map((t) => t.genre) : []),
      ].map((g) => String(g).toLowerCase().trim());

      const sharesGenre = targetGenres.some((tg) =>
        userGenres.some((ug) => ug.includes(tg) || tg.includes(ug))
      );

      if (sharesGenre) {
        seenIds.add(user.id);
        const baseRating = user.tasteMatch ? user.tasteMatch / 20 : 4.6;
        const formattedRating = Number(Math.min(5.0, Math.max(4.0, baseRating)).toFixed(1));

        watchedFriends.push({
          id: user.id,
          name: user.name,
          handle: user.handle || `@${user.name.split(" ")[0].toLowerCase()}`,
          avatar: user.avatar,
          rating: formattedRating,
        });

        if (watchedFriends.length >= 4) break;
      }
    }
  }

  // 3. Fallback (Guest only): If still empty, return top 2 close friends
  if (!sbUser && watchedFriends.length === 0 && allUsers.length > 0) {
    const fallbackSlice = allUsers.slice(0, 2);
    for (const user of fallbackSlice) {
      watchedFriends.push({
        id: user.id,
        name: user.name,
        handle: user.handle || `@${user.name.split(" ")[0].toLowerCase()}`,
        avatar: user.avatar,
        rating: 4.8,
      });
    }
  }

  return watchedFriends;
}
