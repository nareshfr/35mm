/**
 * Social Service Module
 *
 * Manages user social interactions (Followers / Following / Profile lookup).
 * Backed by localStorage + seeded mock profiles with async Promise APIs.
 * Includes clear TODOs for replacing with backend REST endpoints.
 */

import { currentUser, friendsList } from "../data/mockData";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";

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
    return JSON.parse(raw);
  } catch {
    return getInitialSocialState();
  }
}

function writeSocialState(state) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(SOCIAL_EVENT));
  } catch {
    // Ignore storage quota errors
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
 * Fetch full social directory partitioned into following & suggested/mutuals.
 * Used for the community & taste match overview.
 */
export async function getSocialDirectory() {
  const state = readSocialState();
  const myFollowingSet = new Set(state.followingUserIds);
  const allUsers = getAllMockUsers().filter((u) => u.id !== currentUser.id);

  const directory = allUsers.map((u) => {
    const isFollowing = myFollowingSet.has(u.id);
    const followsYou = Boolean(u.followsYou);
    const isMutual = isFollowing && followsYou;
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

    return {
      ...u,
      isFollowing,
      followsYou,
      isMutual,
      followedByIds,
      mutualFriends,
    };
  });

  return {
    following: directory.filter((u) => u.isFollowing),
    suggested: directory.filter((u) => !u.isFollowing),
    all: directory,
  };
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
 * Fetch profile with follower/following stats and follow relationship.
 * TODO: Replace with REST API call GET /api/users/:username
 */
export async function getProfile(idOrHandle) {
  const user = findUser(idOrHandle) || currentUser;
  const state = readSocialState();
  const overrides = state.profileOverrides[user.id] || {};

  const isCurrent = user.id === currentUser.id;
  const isFollowing = !isCurrent && state.followingUserIds.includes(user.id);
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

  const merged = {
    ...user,
    ...overrides,
    isPrivate,
    followersCount,
    followingCount,
    isFollowing,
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

/**
 * Fetch mutual followers for a user.
 * Users who are in both the logged-in user's following list and the target profile's followers list.
 * TODO: Replace with REST API call GET /api/users/:id/mutual-followers
 */
export async function getMutualFollowers(idOrHandle) {
  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return [];

  const state = readSocialState();
  const myFollowingIds = new Set(state.followingUserIds);

  const targetFollowers = await getFollowers(user.id);

  // Mutuals: users following the target whom the current user also follows
  const mutuals = targetFollowers.filter(
    (f) => myFollowingIds.has(f.id) && f.id !== currentUser.id
  );

  return mutuals;
}

/**
 * Check if the logged-in user follows this user.
 * TODO: Replace with REST API check GET /api/users/:id/following-status
 */
export async function isFollowing(idOrHandle) {
  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return false;
  const state = readSocialState();
  return state.followingUserIds.includes(user.id);
}

/**
 * Fetch followers list for a user.
 * TODO: Replace with REST API call GET /api/users/:id/followers
 */
export async function getFollowers(idOrHandle) {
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
 * TODO: Replace with REST API call GET /api/users/:id/following
 */
export async function getFollowing(idOrHandle) {
  const user = findUser(idOrHandle) || currentUser;
  const state = readSocialState();
  const allUsers = getAllMockUsers();

  let candidateFollowing;
  if (user.id === currentUser.id) {
    candidateFollowing = allUsers.filter((u) => state.followingUserIds.includes(u.id));
  } else {
    // For other users, mock a sensible set of following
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
 * Follow a user by ID or handle.
 * Optimistically updates localStorage and dispatches event.
 * TODO: Replace with REST API call POST /api/users/:id/follow
 */
export async function followUser(idOrHandle) {
  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return null;

  const state = readSocialState();
  if (!state.followingUserIds.includes(user.id)) {
    state.followingUserIds.push(user.id);

    // Increment target user followers count
    const curFollowers = state.followerCountOverrides[user.id] ?? (user.followersCount || 100);
    state.followerCountOverrides[user.id] = curFollowers + 1;

    // Increment current user following count
    const curFollowing = state.followingCountOverrides[currentUser.id] ?? 94;
    state.followingCountOverrides[currentUser.id] = curFollowing + 1;

    writeSocialState(state);
  }

  return {
    userId: user.id,
    isFollowing: true,
    followersCount: state.followerCountOverrides[user.id],
    followingCount: state.followingCountOverrides[currentUser.id],
  };
}

/**
 * Unfollow a user by ID or handle.
 * Optimistically updates localStorage and dispatches event.
 * TODO: Replace with REST API call DELETE /api/users/:id/follow
 */
export async function unfollowUser(idOrHandle) {
  const user = findUser(idOrHandle);
  if (!user || user.id === currentUser.id) return null;

  const state = readSocialState();
  const idx = state.followingUserIds.indexOf(user.id);
  if (idx >= 0) {
    state.followingUserIds.splice(idx, 1);

    // Decrement target user followers count
    const curFollowers = state.followerCountOverrides[user.id] ?? (user.followersCount || 100);
    state.followerCountOverrides[user.id] = Math.max(0, curFollowers - 1);

    // Decrement current user following count
    const curFollowing = state.followingCountOverrides[currentUser.id] ?? 94;
    state.followingCountOverrides[currentUser.id] = Math.max(0, curFollowing - 1);

    writeSocialState(state);
  }

  return {
    userId: user.id,
    isFollowing: false,
    followersCount: state.followerCountOverrides[user.id],
    followingCount: state.followingCountOverrides[currentUser.id],
  };
}

/**
 * Update current user's profile info (Bio, Archetype, Name).
 * TODO: Replace with REST API call PATCH /api/users/me
 */
export async function updateProfile(updates = {}) {
  const sanitizedUpdates = { ...updates };
  if (Object.prototype.hasOwnProperty.call(sanitizedUpdates, "banner")) {
    const safe = sanitizeImageUrl(sanitizedUpdates.banner);
    if (safe) sanitizedUpdates.banner = safe;
    else delete sanitizedUpdates.banner;
  }
  if (Object.prototype.hasOwnProperty.call(sanitizedUpdates, "avatar")) {
    const safe = sanitizeImageUrl(sanitizedUpdates.avatar);
    if (safe) sanitizedUpdates.avatar = safe;
    else delete sanitizedUpdates.avatar;
  }
  const state = readSocialState();
  state.profileOverrides[currentUser.id] = {
    ...state.profileOverrides[currentUser.id],
    ...sanitizedUpdates,
    updatedAt: new Date().toISOString(),
  };
  writeSocialState(state);
  emitSocialUpdate();
  return { ...currentUser, ...state.profileOverrides[currentUser.id] };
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
 * Find friends who have watched/logged or favorited a media title (or matching genres).
 *
 * @param {string|object} mediaItem Media title string or candidate media object
 * @returns {Promise<Array<{ id: string, name: string, handle: string, avatar: string, rating: number }>>}
 */
export async function getWatchedByFriends(mediaItem) {
  if (!mediaItem) return [];

  const title = (
    typeof mediaItem === "string" ? mediaItem : mediaItem.title || ""
  ).toLowerCase().trim();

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

  // 3. Fallback: If still empty, return top 2 close friends with default favorable rating
  if (watchedFriends.length === 0 && allUsers.length > 0) {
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
