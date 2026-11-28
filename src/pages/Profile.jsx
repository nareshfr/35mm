import { useState, useEffect, useMemo } from "react";
import {
  Star,
  Film,
  Sparkles,
  Heart,
  ArrowLeft,
  ArrowRight,
  Flame,
  UserPlus,
  UserMinus,
  Check,
  Edit3,
  SlidersHorizontal,
  Sun,
  Moon,
  X,
  Lock,
  Pin,
  ChevronDown,
  LayoutList,
  LayoutGrid,
  LogOut,
} from "lucide-react";
import { currentUser, allMedia, friendsList } from "../data/mockData";
import {
  getLibrary,
  subscribeLibrary,
  buildGenreChordMatrix,
  seedSampleLibrary,
} from "../services/libraryStore";
import { isRealSupabaseUser, getSession } from "../services/authService";
import {
  getProfile,
  getMutualFollowers,
  followUser,
  unfollowUser,
  subscribeSocial,
  updateProfile,
} from "../services/socialService";
import { isFriendWrapPublic } from "../services/wrapService";
import { classifyArchetype } from "../services/tasteFusionEngine";
import TasteDnaSpectrum from "../components/TasteDnaSpectrum";
import TasteFusionModal from "../components/TasteFusionModal";
import SocialFollowModal from "../components/SocialFollowModal";
import EditProfileModal from "../components/EditProfileModal";
import { openMediaDetail } from "../services/mediaDetails";
import GalaxyIcon from "../components/GalaxyIcon";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import { formatCompletedDate } from "../utils/completionDate";

export default function Profile({ friendId, onBack, onNavigate, onViewUser, onOpenFusion, onOpenWrap, onLogout }) {
  const [activeTab, setActiveTab] = useState("favorites"); // 'favorites' | 'dna' (for mobile tab switcher)
  const [libraryItems, setLibraryItems] = useState(() =>
    isRealSupabaseUser() ? [] : allMedia
  );
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedStatus, setSeedStatus] = useState("");
  const [showFusionModal, setShowFusionModal] = useState(false);
  const [socialProfile, setSocialProfile] = useState(null);
  const [loadedProfileKey, setLoadedProfileKey] = useState(null);
  const [hasLoadedLibrary, setHasLoadedLibrary] = useState(false);
  const [mlArchetype, setMlArchetype] = useState(null);
  const [mutualFollowers, setMutualFollowers] = useState([]);
  const [showSocialModal, setShowSocialModal] = useState(false);
  const [socialModalTab, setSocialModalTab] = useState("followers");
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAppearanceModal, setShowAppearanceModal] = useState(false);
  const [currentTheme, setCurrentTheme] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("mv-theme") || "dark" : "dark"));
  const [currentFont, setCurrentFont] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("mv-font") || "helvetica" : "helvetica"));
  const [currentLayout, setCurrentLayout] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("35mm_library_layout") || "shelves" : "shelves"));
  const [isHoveringFollow, setIsHoveringFollow] = useState(false);
  const [scrollY, setScrollY] = useState(0);
  const [showAllFavs, setShowAllFavs] = useState(false);

  useEffect(() => {
    const handleLayoutSync = () => {
      setCurrentLayout(localStorage.getItem("35mm_library_layout") || "shelves");
    };
    window.addEventListener("35mm_layout_change", handleLayoutSync);
    window.addEventListener("storage", handleLayoutSync);
    return () => {
      window.removeEventListener("35mm_layout_change", handleLayoutSync);
      window.removeEventListener("storage", handleLayoutSync);
    };
  }, []);

  const handleLayoutChange = (mode) => {
    setCurrentLayout(mode);
    localStorage.setItem("35mm_library_layout", mode);
    window.dispatchEvent(new Event("35mm_layout_change"));
  };

  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // @migration → `user_preferences.pinned_favourites` column
  const [pinnedIds, setPinnedIds] = useState(() => {
    if (typeof window === "undefined") return ["m1", "m2", "m3"];
    try {
      const saved = localStorage.getItem("35mm_pinned_favourites");
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 3);
      }
    } catch (e) {
      console.error(e);
    }
    return ["m1", "m2", "m3"];
  });

  useEffect(() => {
    try {
      if (localStorage.getItem("35mm_pinned_favourites") === null) {
        localStorage.setItem("35mm_pinned_favourites", JSON.stringify(pinnedIds));
      }
    } catch (e) {
      console.error(e);
    }
  }, [pinnedIds]);

  const togglePin = (mediaId, e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (!isOwnProfile) return;

    setPinnedIds((prev) => {
      let next;
      if (prev.includes(mediaId)) {
        next = prev.filter((id) => id !== mediaId);
      } else if (prev.length >= 3) {
        next = [prev[0], prev[1], mediaId];
      } else {
        next = [...prev, mediaId];
      }
      try {
        localStorage.setItem("35mm_pinned_favourites", JSON.stringify(next));
      } catch (err) {
        console.error(err);
      }
      updateProfile({ pinnedMediaIds: next }).catch(() => {});
      return next;
    });
  };

  const handleThemeChange = (newTheme) => {
    setCurrentTheme(newTheme);
    const root = document.documentElement;
    root.setAttribute("data-theme", newTheme);
    if (newTheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("mv-theme", newTheme);
    window.dispatchEvent(new CustomEvent("mv-theme-changed", { detail: newTheme }));
  };

  const handleFontChange = (newFont) => {
    setCurrentFont(newFont);
    document.documentElement.setAttribute("data-font", newFont);
    localStorage.setItem("mv-font", newFont);
    window.dispatchEvent(new CustomEvent("mv-font-changed", { detail: newFont }));
  };

  const sessionUser = getSession()?.user;
  const normalizedFriendParam = String(friendId || "").replace(/^@/, "").toLowerCase();
  const isOwnProfile =
    !friendId ||
    friendId === currentUser.id ||
    Boolean(
      sessionUser &&
        !sessionUser.isGuest &&
        (friendId === sessionUser.id ||
          (sessionUser.username && normalizedFriendParam === sessionUser.username.toLowerCase()))
    );
  const mockFriend = !isOwnProfile
    ? friendsList.find(
        (f) =>
          f.id === friendId ||
          String(f.handle || "").replace(/^@/, "").toLowerCase() === normalizedFriendParam
      )
    : null;
  const activeFriend = !isOwnProfile ? (socialProfile || mockFriend) : null;
  const isFriendView = !isOwnProfile;
  const targetId = friendId || currentUser.id;
  const isLoadingProfile = loadedProfileKey !== targetId;
  const isLoadingContent = isLoadingProfile || (isOwnProfile && isRealSupabaseUser() && !hasLoadedLibrary);
  const emptyFriendSkeleton = {
    id: friendId || "",
    name: "Explorer",
    handle: "@...",
    avatar: currentUser.avatar,
    banner: currentUser.banner,
    bio: "",
    archetype: "",
    stats: { movies: 0, shows: 0, books: 0, manga: 0 },
    followersCount: 0,
    followingCount: 0,
    favorites: [],
  };
  const baseUser = isOwnProfile ? currentUser : (mockFriend ?? emptyFriendSkeleton);

  const isNonFollowerOfPrivate = Boolean(
    (socialProfile?.isPrivate ?? baseUser.isPrivate) &&
      !isOwnProfile &&
      !(socialProfile?.isFollowing ?? baseUser.isFollowing)
  );

  useEffect(() => {
    let active = true;

    getProfile(targetId)
      .then((prof) => {
        if (active && prof) {
          setSocialProfile(prof);
          if (isOwnProfile && Array.isArray(prof.pinnedMediaIds) && prof.pinnedMediaIds.length > 0) {
            setPinnedIds(prof.pinnedMediaIds.slice(0, 3));
          }
        }
      })
      .finally(() => {
        if (active) setLoadedProfileKey(targetId);
      });

    if (friendId && !isOwnProfile) {
      getMutualFollowers(targetId).then((mutuals) => {
        if (active) {
          setMutualFollowers(mutuals || []);
        }
      });
    } else {
      Promise.resolve().then(() => {
        if (active) {
          setMutualFollowers([]);
        }
      });
    }

    const unsubscribe = subscribeSocial(() => {
      getProfile(targetId).then((prof) => {
        if (active && prof) {
          setSocialProfile(prof);
          if (isOwnProfile && Array.isArray(prof.pinnedMediaIds) && prof.pinnedMediaIds.length > 0) {
            setPinnedIds(prof.pinnedMediaIds.slice(0, 3));
          }
        }
      });
      if (friendId && !isOwnProfile) {
        getMutualFollowers(targetId).then((mutuals) => {
          if (active) {
            setMutualFollowers(mutuals || []);
          }
        });
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [friendId, targetId, isOwnProfile]);

  useEffect(() => {
    let active = true;
    getLibrary()
      .then((items) => {
        if (active && Array.isArray(items)) {
          setLibraryItems(items);
        }
      })
      .finally(() => {
        if (active) setHasLoadedLibrary(true);
      });

    const unsubscribe = subscribeLibrary(() => {
      getLibrary().then((items) => {
        if (active && Array.isArray(items)) {
          setLibraryItems(items);
        }
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const watchedItems = useMemo(() => {
    if (isFriendView) {
      if (isNonFollowerOfPrivate) return [];
      if (socialProfile?.isRealUser) return socialProfile.library || [];
      return activeFriend?.library || activeFriend?.favorites || allMedia;
    }
    return libraryItems;
  }, [isFriendView, isNonFollowerOfPrivate, socialProfile, activeFriend, libraryItems]);

  const chordData = useMemo(() => {
    return buildGenreChordMatrix(watchedItems, 7);
  }, [watchedItems]);

  useEffect(() => {
    if (isNonFollowerOfPrivate || watchedItems.length === 0) {
      return undefined;
    }
    let active = true;
    classifyArchetype(watchedItems)
      .then((res) => {
        if (active && res?.archetype) {
          setMlArchetype(res);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [watchedItems, isNonFollowerOfPrivate]);

  const effectiveMlArchetype =
    isNonFollowerOfPrivate || watchedItems.length === 0 ? null : mlArchetype;

  const profileUser = useMemo(() => {
    const merged = {
      ...baseUser,
      ...(socialProfile || {}),
      stats: {
        ...baseUser.stats,
        ...(socialProfile?.stats || {}),
      },
    };
    const explicitArch = merged.archetype && merged.archetype.trim();
    if ((!explicitArch || explicitArch === "Film Explorer") && effectiveMlArchetype?.archetype) {
      merged.archetype = effectiveMlArchetype.archetype;
    }
    if (effectiveMlArchetype?.description) {
      merged.archetypeDescription = effectiveMlArchetype.description;
    }
    return merged;
  }, [baseUser, socialProfile, effectiveMlArchetype]);

  // Live format counts for signed-in Supabase user or real friend view
  const displayStats = useMemo(() => {
    if (isOwnProfile && isRealSupabaseUser()) {
      return {
        movies: libraryItems.filter((m) => m.category === "Movies").length,
        shows: libraryItems.filter((m) => m.category === "Shows").length,
        books: libraryItems.filter((m) => m.category === "Books").length,
        manga: libraryItems.filter((m) => m.category === "Manga").length,
      };
    }
    if (isFriendView && isNonFollowerOfPrivate) {
      return { movies: 0, shows: 0, books: 0, manga: 0 };
    }
    return profileUser.stats || { movies: 78, shows: 26, books: 22, manga: 16 };
  }, [isOwnProfile, isFriendView, isNonFollowerOfPrivate, libraryItems, profileUser.stats]);

  // Favorites shelf
  const favorites = useMemo(() => {
    if (isFriendView) {
      if (isNonFollowerOfPrivate) return [];
      if (socialProfile?.isRealUser) {
        return (socialProfile.library || []).filter((m) => m.favorite);
      }
      return activeFriend?.favorites ?? activeFriend?.sharedFavorites ?? [];
    }
    return libraryItems.filter((m) => m.favorite);
  }, [isFriendView, isNonFollowerOfPrivate, socialProfile, activeFriend, libraryItems]);

  const { pinnedFavorites, remainingFavorites } = useMemo(() => {
    const pinnedMap = new Map();
    const favById = new Map(favorites.map((f) => [f.id, f]));
    const pinned = [];

    for (const id of pinnedIds) {
      const item = favById.get(id);
      if (item) {
        pinned.push(item);
        pinnedMap.set(id, true);
      }
    }

    const remaining = favorites.filter((f) => !pinnedMap.has(f.id));
    return { pinnedFavorites: pinned, remainingFavorites: remaining };
  }, [favorites, pinnedIds]);

  const orderedFavorites = useMemo(() => {
    return [...pinnedFavorites, ...remainingFavorites];
  }, [pinnedFavorites, remainingFavorites]);

  const handleToggleFollow = async () => {
    if (!profileUser?.id || isOwnProfile) return;
    const currentlyFollowing = Boolean(profileUser.isFollowing);
    const currentlyRequested = Boolean(profileUser.isRequested || profileUser.followStatus === "pending");

    if (currentlyFollowing || currentlyRequested) {
      setSocialProfile((prev) => ({
        ...prev,
        isFollowing: false,
        isRequested: false,
        followStatus: null,
        followersCount: currentlyFollowing
          ? Math.max(0, (prev?.followersCount || 0) - 1)
          : (prev?.followersCount || 0),
      }));
      await unfollowUser(profileUser.id);
      return;
    }

    const willRequest = Boolean(profileUser.isPrivate);
    setSocialProfile((prev) => ({
      ...prev,
      isFollowing: !willRequest,
      isRequested: willRequest,
      followStatus: willRequest ? "pending" : "accepted",
      followersCount: !willRequest
        ? (prev?.followersCount || 0) + 1
        : (prev?.followersCount || 0),
    }));
    await followUser(profileUser.id);
  };

  const handleSelectUserFromModal = (user) => {
    setShowSocialModal(false);
    if (user?.id) {
      onViewUser?.(user.id);
    }
  };

  const renderMutualText = (mutuals) => {
    if (!mutuals || mutuals.length === 0) return null;
    if (mutuals.length === 1) {
      return (
        <span>
          Followed by <strong className="font-semibold text-[var(--mv-text)]">{mutuals[0].name}</strong>
        </span>
      );
    }
    if (mutuals.length === 2) {
      return (
        <span>
          Followed by <strong className="font-semibold text-[var(--mv-text)]">{mutuals[0].name}</strong> and{" "}
          <strong className="font-semibold text-[var(--mv-text)]">{mutuals[1].name}</strong>
        </span>
      );
    }
    const remaining = mutuals.length - 1;
    return (
      <span>
        Followed by <strong className="font-semibold text-[var(--mv-text)]">{mutuals[0].name}</strong> &amp;{" "}
        <strong className="font-semibold text-[var(--mv-text)]">
          {remaining} other{remaining > 1 ? "s" : ""}
        </strong>
      </span>
    );
  };

  const renderFavoriteCard = (media) => {
    const isPinned = pinnedIds.includes(media.id);
    return (
      <article
        key={media.id || media.title}
        onClick={() => openMediaDetail(media)}
        className="group relative flex cursor-pointer flex-col transition-all duration-200 hover:-translate-y-0.5"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-black/40 shadow-xs border border-[var(--mv-border)]/60 transition-colors duration-200 group-hover:border-[var(--mv-accent)]/60">
          <img
            src={media.poster}
            alt={media.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
          <div className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400 backdrop-blur-md">
            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
            <span className="tabular-nums">{media.rating}</span>
          </div>

          {isOwnProfile && (
            <button
              type="button"
              onClick={(e) => togglePin(media.id, e)}
              aria-label={isPinned ? "Unpin title" : "Pin title to Top 3"}
              title={isPinned ? "Unpin title" : "Pin to Top 3"}
              className={`absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-md transition-all active:scale-90 cursor-pointer ${
                isPinned
                  ? "bg-[#e11d48] text-white shadow-sm opacity-100"
                  : "bg-black/60 text-white/70 hover:text-white hover:bg-black/80 opacity-0 group-hover:opacity-100"
              }`}
            >
              <Pin className={`h-3 w-3 ${isPinned ? "fill-white" : ""}`} />
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-col">
          <div className="flex items-center justify-between gap-1">
            <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
              {media.title}
            </h4>
            {isPinned && (
              <span className="shrink-0 text-[10px] font-bold text-[#e11d48] flex items-center gap-0.5">
                <Pin className="h-2.5 w-2.5 fill-[#e11d48]" /> Top 3
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--mv-muted)] tabular-nums truncate">
            {media.completedAt
              ? formatCompletedDate(media.completedAt, media.completedPrecision || "day")
              : media.year}{" "}
            · {media.category}
          </p>
        </div>
      </article>
    );
  };

  const renderMobilePosterCard = (media) => {
    const isPinned = pinnedIds.includes(media.id);
    return (
      <article
        key={media.id || media.title}
        onClick={() => openMediaDetail(media)}
        className="group relative cursor-pointer flex flex-col transition-all duration-200 active:scale-95"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-black/40 shadow-xs border border-[var(--mv-border)]/60">
          <img
            src={media.poster}
            alt={media.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
          />

          {/* Rating Badge */}
          <div className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-full border border-amber-400/30 bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400 backdrop-blur-md">
            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
            <span className="tabular-nums">{media.rating}</span>
          </div>

          {/* Subtle Corner Pin Icon (Own Profile) */}
          {isOwnProfile && (
            <button
              type="button"
              onClick={(e) => togglePin(media.id, e)}
              aria-label={isPinned ? "Unpin title" : "Pin title to Top 3"}
              title={isPinned ? "Unpin title" : "Pin to Top 3"}
              className={`absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-md transition-all active:scale-90 cursor-pointer ${
                isPinned
                  ? "bg-[#e11d48] text-white shadow-sm"
                  : "bg-black/60 text-white/70 hover:text-white hover:bg-black/80"
              }`}
            >
              <Pin className={`h-3 w-3 ${isPinned ? "fill-white" : ""}`} />
            </button>
          )}

          {/* Bottom gradient title scrim */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-1.5 pt-5">
            <p className="line-clamp-1 text-[10px] font-semibold text-white drop-shadow-xs">
              {media.title}
            </p>
            <div className="flex items-center justify-between text-[9px] text-white/75 tabular-nums">
              <span>
                {media.completedAt
                  ? formatCompletedDate(media.completedAt, media.completedPrecision || "day")
                  : media.year}
              </span>
              {isPinned && <span className="text-[#f43f5e] font-bold">Top 3</span>}
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="relative space-y-6 pt-0 sm:pt-2 md:pt-4">
      {/* 1. True Full-Viewport Edge-to-Edge Atmospheric Background Banner */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[380px] sm:h-[440px] md:h-[520px] w-screen overflow-hidden z-0"
        style={{
          opacity: Math.max(0, 1 - scrollY / 400),
          maskImage:
            "linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.72) 48%, rgba(0,0,0,0.28) 78%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.72) 48%, rgba(0,0,0,0.28) 78%, transparent 100%)",
        }}
      >
        <img
          src={
            sanitizeImageUrl(profileUser.banner) ||
            "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80"
          }
          alt=""
          className="h-full w-full object-cover object-center opacity-65 dark:opacity-55"
          onError={(e) => {
            e.target.src =
              "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80";
          }}
        />
        {/* Subtle left-side readability cushion behind identity text + seamless bottom dissolve */}
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--mv-bg)]/55 via-[var(--mv-bg)]/15 to-transparent pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--mv-bg)] via-[var(--mv-bg)]/25 to-transparent pointer-events-none" />
      </div>

      {/* Top Identity / Navigation Bar (< md on mobile) */}
      <div className="relative z-10 flex items-center justify-between pb-1 md:hidden">
        {/* Top-Left: Mobile-only (@handle + back button if friend) */}
        <div className="flex items-center gap-2">
          {isFriendView && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to friends"
              title="Back to friends"
              className="h-7 w-7 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:bg-[var(--mv-card)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-xs cursor-pointer outline-none focus:outline-none shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          )}
          {/* Instagram-style top-left @handle ONLY on mobile (< md) */}
          <span className="font-bold text-sm text-[var(--mv-text)] tracking-tight flex items-center gap-1">
            <span>{profileUser.handle || profileUser.username}</span>
            {profileUser.isPrivate && <Lock className="h-3 w-3 text-[var(--mv-muted)]" />}
          </span>
        </div>

        {/* Top-Right: Circular Action Icons (Own Profile Mobile) */}
        {isOwnProfile && (
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => onNavigate?.("Galaxy")}
              aria-label="Explore in 3D Galaxy"
              title="Explore in 3D Galaxy"
              className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-xs cursor-pointer outline-none focus:outline-none"
            >
              <GalaxyIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowEditModal(true)}
              aria-label="Edit profile"
              title="Edit profile"
              className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-xs cursor-pointer outline-none focus:outline-none"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowAppearanceModal(true)}
              aria-label="Appearance & style"
              title="Appearance & style"
              className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-xs cursor-pointer outline-none focus:outline-none"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Profile Header Details (Floating directly over atmospheric dissolved canvas) */}
      <div className="relative z-10 space-y-4">
          {/* Mobile Header Layout (< md) — Instagram-Inspired Compact Header */}
          <div className="md:hidden">
            {/* Left Avatar + Right Stats Row */}
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <img
                  src={
                    sanitizeImageUrl(profileUser.avatar) ||
                    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80"
                  }
                  alt={profileUser.name}
                  className="h-20 w-20 rounded-2xl border-4 border-[var(--mv-bg)] object-cover shadow-md"
                  onError={(e) => {
                    e.target.src =
                      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                  }}
                />
              </div>

              {/* Right of Avatar: 2 crisp stacked stat columns cleanly spaced */}
              <div className="flex-1 flex items-center justify-around text-center px-2">
                <button
                  type="button"
                  onClick={() => {
                    setSocialModalTab("followers");
                    setShowSocialModal(true);
                  }}
                  className="flex flex-col items-center cursor-pointer transition-opacity duration-150 hover:opacity-80 outline-none"
                >
                  <span className="text-base font-bold text-[var(--mv-text)] tabular-nums">
                    {profileUser.followersCount ?? 128}
                  </span>
                  <span className="text-[11px] text-[var(--mv-muted)]">Followers</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSocialModalTab("following");
                    setShowSocialModal(true);
                  }}
                  className="flex flex-col items-center cursor-pointer transition-opacity duration-150 hover:opacity-80 outline-none"
                >
                  <span className="text-base font-bold text-[var(--mv-text)] tabular-nums">
                    {profileUser.followingCount ?? 95}
                  </span>
                  <span className="text-[11px] text-[var(--mv-muted)]">Following</span>
                </button>
              </div>
            </div>

            {/* Left-Aligned Bio Block Directly Below */}
            <div className="mt-3 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-[var(--mv-text)] truncate">
                  {profileUser.name}
                </h1>
                {profileUser.archetype && profileUser.archetype.trim() && profileUser.archetype.trim() !== "-" && (
                  <span
                    title={profileUser.archetypeDescription || undefined}
                    className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mv-accent-deep)] shadow-xs"
                  >
                    {profileUser.archetype.trim()}
                  </span>
                )}
                {profileUser.isPrivate && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--mv-muted)] shadow-xs"
                    title="Private account"
                  >
                    <Lock className="h-3 w-3 text-[var(--mv-muted)]" />
                    <span>Private</span>
                  </span>
                )}
                {!isOwnProfile && profileUser.followsYou && (
                  <span className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--mv-muted)]">
                    Follows you
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-xs text-[var(--mv-text)] leading-relaxed">
                {profileUser.bio}
              </p>

              {/* Mutual Followers (Friend Profile) */}
              {!isOwnProfile && mutualFollowers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSocialModalTab("mutuals");
                    setShowSocialModal(true);
                  }}
                  className="group mt-2 flex items-center gap-2 text-left text-xs text-[var(--mv-muted)] transition-colors duration-150 hover:text-[var(--mv-text)]"
                >
                  <div className="flex -space-x-1.5 overflow-hidden">
                    {mutualFollowers.slice(0, 3).map((mf) => (
                      <img
                        key={mf.id}
                        src={mf.avatar}
                        alt={mf.name}
                        className="inline-block h-5 w-5 rounded-full border border-[var(--mv-card)] object-cover"
                      />
                    ))}
                  </div>
                  <span className="group-hover:underline">
                    {renderMutualText(mutualFollowers)}
                  </span>
                </button>
              )}

              {/* Mobile Action Row */}
              {isOwnProfile ? (
                /* Own Profile: Signature 35mm Pink/Crimson 2026 Wrap button */
                <button
                  type="button"
                  onClick={() => (onOpenWrap ? onOpenWrap(undefined) : onNavigate?.("Wrap"))}
                  className="group mt-3 w-full flex items-center justify-between rounded-xl bg-[#e11d48] text-white hover:bg-[#be123c] shadow-xs active:scale-95 transition-all px-3.5 py-2.5 text-left cursor-pointer outline-none focus:outline-none"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-7 w-7 rounded-lg bg-white/20 text-white flex items-center justify-center shrink-0">
                      <Film className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-xs font-bold text-white tracking-tight">
                      2026 Wrap
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-xs font-semibold text-white/95 shrink-0">
                    <span className="text-[11px]">View reel</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </div>
                </button>
              ) : (
                /* Friend Profile: Horizontal 2-button row + compact 2026 Wrap strip */
                <div className="mt-3 space-y-2">
                  <div className={isNonFollowerOfPrivate ? "grid grid-cols-1" : "grid grid-cols-2 gap-2"}>
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      onMouseEnter={() => setIsHoveringFollow(true)}
                      onMouseLeave={() => setIsHoveringFollow(false)}
                      className={`h-8 px-3 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 shadow-xs transition-colors duration-150 active:scale-95 whitespace-nowrap cursor-pointer ${
                        profileUser.isFollowing
                          ? isHoveringFollow
                            ? "border border-[#e11d48]/40 bg-[#e11d48]/10 text-[#e11d48] hover:bg-[#e11d48]/20"
                            : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-[#e11d48]/40"
                          : profileUser.isRequested || profileUser.followStatus === "pending"
                          ? "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:border-[#e11d48]/40 hover:text-[#e11d48]"
                          : "bg-[var(--mv-accent)] text-[var(--mv-active-text)] hover:opacity-90"
                      }`}
                    >
                      {profileUser.isFollowing ? (
                        isHoveringFollow ? (
                          <>
                            <UserMinus className="h-3.5 w-3.5" />
                            <span>Unfollow</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--mv-text)]" />
                            <span>Following</span>
                          </>
                        )
                      ) : profileUser.isRequested || profileUser.followStatus === "pending" ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Requested</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>

                    {!isNonFollowerOfPrivate && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenFusion) {
                            onOpenFusion(friendId || activeFriend?.id || "f1");
                          } else if (onNavigate) {
                            onNavigate("Taste Fusion");
                          } else {
                            setShowFusionModal(true);
                          }
                        }}
                        className="h-8 px-3 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs transition-colors duration-150 hover:brightness-105 active:scale-95 whitespace-nowrap cursor-pointer"
                      >
                        <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)] text-[var(--mv-accent-deep)]" />
                        <span>Compare taste</span>
                        {activeFriend?.tasteMatch && (
                          <span className="ml-1 rounded-full bg-[var(--mv-card)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mv-text)] tabular-nums shadow-xs">
                            {activeFriend.tasteMatch}%
                          </span>
                        )}
                      </button>
                    )}
                  </div>

                  {!isNonFollowerOfPrivate && profileUser.wrapPublic !== false && isFriendWrapPublic(profileUser.id) && (
                    <button
                      type="button"
                      onClick={() => (onOpenWrap ? onOpenWrap(profileUser.id) : onNavigate?.("Wrap"))}
                      className="group w-full flex items-center justify-between rounded-xl bg-[#e11d48] text-white hover:bg-[#be123c] shadow-xs active:scale-95 transition-all px-3.5 py-2.5 text-left cursor-pointer outline-none focus:outline-none"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-7 w-7 rounded-lg bg-white/20 text-white flex items-center justify-center shrink-0">
                          <Film className="h-3.5 w-3.5" />
                        </div>
                        <span className="text-xs font-bold text-white tracking-tight">
                          2026 Wrap
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-xs font-semibold text-white/95 shrink-0">
                        <span className="text-[11px]">View reel</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Header Layout (md: and up) — Left info + Right Actions */}
          <div className="hidden md:flex md:items-start md:justify-between gap-6">
            {/* Left: Avatar + Details */}
            <div className="flex items-start gap-6 min-w-0 flex-1">
              {isFriendView && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to friends"
                  title="Back to friends"
                  className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:bg-[var(--mv-card)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-xs cursor-pointer outline-none shrink-0 self-center"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="relative shrink-0">
                <img
                  src={
                    sanitizeImageUrl(profileUser.avatar) ||
                    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80"
                  }
                  alt={profileUser.name}
                  className="h-24 w-24 rounded-2xl border-4 border-[var(--mv-bg)] object-cover shadow-md"
                  onError={(e) => {
                    e.target.src =
                      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                  }}
                />
              </div>

              <div className="min-w-0 flex-1">
                {/* Name + Archetype + Private */}
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-[var(--mv-text)] truncate">
                    {profileUser.name}
                  </h1>
                  {profileUser.archetype && profileUser.archetype.trim() && profileUser.archetype.trim() !== "-" && (
                    <span
                      title={profileUser.archetypeDescription || undefined}
                      className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mv-accent-deep)] shadow-xs"
                    >
                      {profileUser.archetype.trim()}
                    </span>
                  )}
                  {profileUser.isPrivate && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--mv-muted)] shadow-xs"
                      title="Private account"
                    >
                      <Lock className="h-3 w-3 text-[var(--mv-muted)]" />
                      <span>Private</span>
                    </span>
                  )}
                </div>

                {/* @handle + Follows you */}
                <div className="mt-1 flex items-center gap-2 text-xs text-[var(--mv-muted)]">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <span>{profileUser.handle || profileUser.username}</span>
                    {profileUser.isPrivate && <Lock className="h-3 w-3 text-[var(--mv-muted)]" />}
                  </span>
                  {!isOwnProfile && profileUser.followsYou && (
                    <span className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--mv-muted)]">
                      Follows you
                    </span>
                  )}
                </div>

                {/* Followers & Following (Clickable) */}
                <div className="mt-2 flex items-center gap-2 text-xs text-[var(--mv-muted)]">
                  <button
                    type="button"
                    onClick={() => {
                      setSocialModalTab("followers");
                      setShowSocialModal(true);
                    }}
                    className="font-medium text-[var(--mv-text)] transition-colors duration-150 hover:text-[var(--mv-accent-deep)] hover:underline cursor-pointer"
                  >
                    <strong className="font-bold text-[var(--mv-text)] tabular-nums">
                      {profileUser.followersCount ?? 128}
                    </strong>{" "}
                    Followers
                  </button>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSocialModalTab("following");
                      setShowSocialModal(true);
                    }}
                    className="font-medium text-[var(--mv-text)] transition-colors duration-150 hover:text-[var(--mv-accent-deep)] hover:underline cursor-pointer"
                  >
                    <strong className="font-bold text-[var(--mv-text)] tabular-nums">
                      {profileUser.followingCount ?? 94}
                    </strong>{" "}
                    Following
                  </button>
                </div>

                {/* Bio */}
                <p className="mt-2 line-clamp-2 max-w-xl text-sm text-[var(--mv-text)] leading-relaxed">
                  {profileUser.bio}
                </p>

                {/* Mutual Followers (Friend Profile) */}
                {!isOwnProfile && mutualFollowers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSocialModalTab("mutuals");
                      setShowSocialModal(true);
                    }}
                    className="group mt-2 flex items-center gap-2 text-left text-xs text-[var(--mv-muted)] transition-colors duration-150 hover:text-[var(--mv-text)]"
                  >
                    <div className="flex -space-x-1.5 overflow-hidden">
                      {mutualFollowers.slice(0, 3).map((mf) => (
                        <img
                          key={mf.id}
                          src={mf.avatar}
                          alt={mf.name}
                          className="inline-block h-5 w-5 rounded-full border border-[var(--mv-card)] object-cover"
                        />
                      ))}
                    </div>
                    <span className="group-hover:underline">
                      {renderMutualText(mutualFollowers)}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Right: Anchored Actions / 2026 Wrap + Edit/Appearance on Desktop */}
            <div className="shrink-0 flex items-center gap-2.5 self-center">
              {isOwnProfile ? (
                /* Own Profile Desktop: Edit + Appearance + Signature 35mm Pink/Crimson 2026 Wrap button */
                <>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowEditModal(true)}
                      aria-label="Edit profile"
                      title="Edit profile"
                      className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-2xs cursor-pointer outline-none"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAppearanceModal(true)}
                      aria-label="Appearance & style"
                      title="Appearance & style"
                      className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] backdrop-blur-md flex items-center justify-center transition-colors duration-150 active:scale-95 shadow-2xs cursor-pointer outline-none"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => (onOpenWrap ? onOpenWrap(undefined) : onNavigate?.("Wrap"))}
                    className="group flex items-center gap-2 rounded-full bg-[#e11d48] text-white hover:bg-[#be123c] shadow-xs active:scale-95 transition-all px-4 py-2 text-xs font-semibold cursor-pointer outline-none whitespace-nowrap"
                  >
                    <Film className="h-3.5 w-3.5 shrink-0" />
                    <span>2026 Wrap</span>
                    <span className="text-white/40">·</span>
                    <span className="flex items-center gap-1 text-[11px] text-white/90 font-medium">
                      View reel
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </span>
                  </button>
                </>
              ) : (
                /* Friend Profile Desktop: Paired cleanly together on right */
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleToggleFollow}
                    onMouseEnter={() => setIsHoveringFollow(true)}
                    onMouseLeave={() => setIsHoveringFollow(false)}
                    className={`h-8 px-4 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 shadow-xs transition-colors duration-150 active:scale-95 whitespace-nowrap cursor-pointer ${
                      profileUser.isFollowing
                        ? isHoveringFollow
                          ? "border border-[#e11d48]/40 bg-[#e11d48]/10 text-[#e11d48] hover:bg-[#e11d48]/20"
                          : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-[#e11d48]/40"
                        : profileUser.isRequested || profileUser.followStatus === "pending"
                        ? "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:border-[#e11d48]/40 hover:text-[#e11d48]"
                        : "bg-[var(--mv-accent)] text-[var(--mv-active-text)] hover:opacity-90"
                    }`}
                  >
                    {profileUser.isFollowing ? (
                      isHoveringFollow ? (
                        <>
                          <UserMinus className="h-3.5 w-3.5" />
                          <span>Unfollow</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--mv-text)]" />
                          <span>Following</span>
                        </>
                      )
                    ) : profileUser.isRequested || profileUser.followStatus === "pending" ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Requested</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>

                  {!isNonFollowerOfPrivate && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenFusion) {
                          onOpenFusion(friendId || activeFriend?.id || "f1");
                        } else if (onNavigate) {
                          onNavigate("Taste Fusion");
                        } else {
                          setShowFusionModal(true);
                        }
                      }}
                      className="h-8 px-4 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs transition-colors duration-150 hover:brightness-105 active:scale-95 whitespace-nowrap cursor-pointer"
                    >
                      <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)] text-[var(--mv-accent-deep)]" />
                      <span>Compare taste</span>
                      {activeFriend?.tasteMatch && (
                        <span className="ml-1 rounded-full bg-[var(--mv-card)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mv-text)] tabular-nums shadow-xs">
                          {activeFriend.tasteMatch}%
                        </span>
                      )}
                    </button>
                  )}

                  {!isNonFollowerOfPrivate && profileUser.wrapPublic !== false && isFriendWrapPublic(profileUser.id) && (
                    <button
                      type="button"
                      onClick={() => (onOpenWrap ? onOpenWrap(profileUser.id) : onNavigate?.("Wrap"))}
                      className="group flex items-center gap-2 rounded-full bg-[#e11d48] text-white hover:bg-[#be123c] shadow-xs active:scale-95 transition-all px-3.5 py-1.5 text-xs font-semibold cursor-pointer outline-none whitespace-nowrap"
                    >
                      <Film className="h-3.5 w-3.5 shrink-0" />
                      <span>2026 Wrap</span>
                      <span className="flex items-center gap-1 text-[11px] text-white/90 font-medium">
                        View reel
                        <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4-Format Breakdown: Hidden for locked private accounts */}
          {!isNonFollowerOfPrivate && (
          <div className="mt-4 grid grid-cols-4 gap-2 text-center md:flex md:items-center md:gap-10 md:text-left py-2">
            <div>
              <div className="font-bold tabular-nums text-[var(--mv-text)] text-sm sm:text-base">
                {displayStats.movies ?? 0}
              </div>
              <div className="text-[11px] text-[var(--mv-muted)]">Movies</div>
            </div>
            <div>
              <div className="font-bold tabular-nums text-[var(--mv-text)] text-sm sm:text-base">
                {displayStats.shows ?? 0}
              </div>
              <div className="text-[11px] text-[var(--mv-muted)]">Series</div>
            </div>
            <div>
              <div className="font-bold tabular-nums text-[var(--mv-text)] text-sm sm:text-base">
                {displayStats.books ?? 0}
              </div>
              <div className="text-[11px] text-[var(--mv-muted)]">Books</div>
            </div>
            <div>
              <div className="font-bold tabular-nums text-[var(--mv-text)] text-sm sm:text-base">
                {displayStats.manga ?? 0}
              </div>
              <div className="text-[11px] text-[var(--mv-muted)]">Manga</div>
            </div>
          </div>
          )}
        </div>

      {/* 2. Main Profile Content: Skeleton while loading; Locked Private State if private and non-follower; otherwise Taste DNA & Favourites */}
      <div className="relative z-10 space-y-6">
        {isLoadingContent ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse py-4">
            <div className="lg:col-span-5 space-y-3">
              <div className="h-4 w-40 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-3 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-9 rounded-lg bg-black/[0.04] dark:bg-white/[0.05]" />
              ))}
            </div>
            <div className="lg:col-span-7 space-y-3">
              <div className="h-4 w-44 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-4">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="aspect-[2/3] rounded-xl bg-black/[0.05] dark:bg-white/[0.06]" />
                ))}
              </div>
            </div>
          </div>
        ) : isNonFollowerOfPrivate ? (
          <section className="py-16 sm:py-20 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] backdrop-blur-md">
              <Lock className="h-5 w-5 text-zinc-700 dark:text-zinc-300" />
            </div>
            <h2 className="mt-4 text-base font-bold text-zinc-900 dark:text-zinc-100">
              This account is private
            </h2>
            <p className="mt-1.5 max-w-sm mx-auto text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {profileUser.isRequested || profileUser.followStatus === "pending"
                ? `Request sent — waiting for @${String(profileUser.handle || profileUser.username || "").replace(/^@/, "")} to accept.`
                : `Follow @${String(profileUser.handle || profileUser.username || "").replace(/^@/, "")} to see their archive, Taste DNA, and favourites.`}
            </p>
          </section>
        ) : (
          <>
            {/* Desktop Side-by-Side Layout (lg:grid-cols-12 gap-8) */}
            <div className="hidden lg:grid lg:grid-cols-12 lg:gap-8 items-start">
              {/* Left Column (5 cols): Taste DNA Distribution */}
              <section className="lg:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 text-[var(--mv-muted)]">
                      Genre co-occurrence matrix
                    </span>
                    <h2 className="mt-0.5 text-base font-bold text-zinc-900 dark:text-zinc-100 text-[var(--mv-text)]">
                      Taste DNA distribution
                    </h2>
                  </div>
                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => onNavigate?.("Galaxy")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/15 bg-black/5 dark:bg-white/10 text-zinc-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/15 px-3 py-1 text-xs font-semibold transition-colors duration-150 cursor-pointer shadow-2xs active:scale-95"
                    >
                      <GalaxyIcon className="h-3.5 w-3.5" />
                      <span>Explore in 3D Galaxy ↗</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-col items-center">
                  <TasteDnaSpectrum
                    chordData={chordData}
                    canFilterGalaxy={isOwnProfile}
                    onSelectGenre={isOwnProfile ? (genre) => onNavigate?.("Galaxy", { genre }) : undefined}
                    onExplore={() => onNavigate?.("Galaxy")}
                  />
                </div>
              </section>

              {/* Right Column (7 cols): All-Time Favourites Multi-Row Grid */}
              <section className="lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 text-[var(--mv-text)]">
                      All-time favourites
                    </h2>
                    <span className="rounded-full bg-black/5 dark:bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {orderedFavorites.length}
                    </span>
                  </div>
                </div>

                {orderedFavorites.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] bg-[var(--mv-bg)]/40 p-10 text-center">
                    <Heart className="h-7 w-7 text-[var(--mv-muted)] opacity-50" />
                    <p className="mt-3 text-xs font-medium text-[var(--mv-text)]">
                      No favourites yet
                    </p>
                    <p className="mt-1 max-w-xs text-[11px] text-[var(--mv-muted)]">
                      Tap the heart on any movie, show, book, or manga in your library to showcase it here.
                    </p>
                  </div>
                ) : (
                  <div className="relative">
                    <div
                      className={`grid lg:grid-cols-4 xl:grid-cols-5 gap-4 transition-all duration-300 ${
                        orderedFavorites.length <= 5 || showAllFavs
                          ? "max-h-none"
                          : "max-h-[440px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_65%,transparent_100%)]"
                      }`}
                    >
                      {orderedFavorites.map((media) => renderFavoriteCard(media))}
                    </div>

                    {/* Understated Centered Expand / Collapse Button (only when > 5 favourites) */}
                    {orderedFavorites.length > 5 && (
                      <div className={`flex justify-center ${showAllFavs ? "mt-4" : "-mt-6 relative z-10"}`}>
                        <button
                          type="button"
                          onClick={() => setShowAllFavs(!showAllFavs)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/15 bg-[var(--mv-card)]/90 backdrop-blur-md px-4 py-1.5 text-xs font-medium text-[var(--mv-text)] shadow-xs hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] transition-all duration-150 active:scale-95 cursor-pointer"
                        >
                          <span>
                            {showAllFavs
                              ? "Show less"
                              : `Show all (${orderedFavorites.length})`}
                          </span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform duration-200 ${
                              showAllFavs ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* 3. Mobile / Tablet Tabbed Layout (lg:hidden) */}
            <div className="lg:hidden space-y-4">
              {/* Slim Instagram-Style Full-Width Tabs */}
              <div className="relative grid grid-cols-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("favorites")}
                  className={`flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                    activeTab === "favorites"
                      ? "text-zinc-900 dark:text-zinc-100 text-[var(--mv-text)]"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  <Heart className={`h-4 w-4 ${activeTab === "favorites" ? "fill-[#e11d48] text-[#e11d48]" : ""}`} />
                  <span>Favourites</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("dna")}
                  className={`flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                    activeTab === "dna"
                      ? "text-zinc-900 dark:text-zinc-100 text-[var(--mv-text)]"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  <Sparkles className={`h-4 w-4 ${activeTab === "dna" ? "text-[#e11d48]" : ""}`} />
                  <span>Taste DNA</span>
                </button>

                {/* Sleek 2px pink active bottom underline */}
                <div
                  className={`absolute bottom-0 h-0.5 w-1/2 bg-[#e11d48] rounded-full transition-transform duration-250 ease-out pointer-events-none ${
                    activeTab === "favorites" ? "translate-x-0" : "translate-x-full"
                  }`}
                />
              </div>

              {/* Mobile Tab Content */}
              {activeTab === "dna" ? (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 text-[var(--mv-muted)]">
                        Genre co-occurrence matrix
                      </span>
                      <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 text-[var(--mv-text)]">
                        {profileUser.name}'s taste DNA distribution
                      </h2>
                    </div>
                    {isOwnProfile && (
                      <button
                        type="button"
                        onClick={() => onNavigate?.("Galaxy")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/10 dark:border-white/15 bg-black/5 dark:bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/15 transition-colors duration-150 cursor-pointer shadow-2xs active:scale-95 whitespace-nowrap"
                      >
                        <GalaxyIcon className="h-3 w-3" />
                        <span>Explore in 3D Galaxy ↗</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col items-center">
                    <TasteDnaSpectrum
                      chordData={chordData}
                      canFilterGalaxy={isOwnProfile}
                      onSelectGenre={isOwnProfile ? (genre) => onNavigate?.("Galaxy", { genre }) : undefined}
                      onExplore={() => onNavigate?.("Galaxy")}
                    />
                  </div>
                </section>
              ) : (
                <section className="space-y-4">
                  {/* Pinned Top 3 Row */}
                  {pinnedFavorites.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#e11d48]">
                          ABSOLUTE CINEMA · TOP 3
                        </span>
                        {isOwnProfile && (
                          <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium">
                            {pinnedFavorites.length}/3 pinned
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
                        {pinnedFavorites.map((media) => renderMobilePosterCard(media))}
                      </div>
                    </div>
                  )}

                  {/* Remaining / All Favourites 3-Col Grid */}
                  {favorites.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] bg-[var(--mv-bg)]/40 p-8 text-center">
                      <Heart className="h-6 w-6 text-[var(--mv-muted)] opacity-50" />
                      <p className="mt-2 text-xs font-medium text-[var(--mv-text)]">
                        No favourites yet
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--mv-muted)]">
                        Tap the heart on any title in your library.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {pinnedFavorites.length > 0 && remainingFavorites.length > 0 && (
                        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 pt-1">
                          Favourites
                        </div>
                      )}
                      <div className="grid grid-cols-3 gap-2.5">
                        {(pinnedFavorites.length > 0 ? remainingFavorites : favorites).map((media) =>
                          renderMobilePosterCard(media)
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          </>
        )}
      </div>

      {/* Modals */}
      {showFusionModal && (activeFriend || profileUser) && (
        <TasteFusionModal
          friend={activeFriend || profileUser}
          onClose={() => setShowFusionModal(false)}
        />
      )}

      {showSocialModal && (
        <SocialFollowModal
          isOpen={showSocialModal}
          initialTab={socialModalTab}
          targetUser={profileUser}
          onClose={() => setShowSocialModal(false)}
          onSelectUser={handleSelectUserFromModal}
        />
      )}

      {showAppearanceModal && (
        <div
          onClick={() => setShowAppearanceModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 sm:p-6 shadow-2xl space-y-5"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-1">
              <div>
                <h3 className="text-base font-bold text-[var(--mv-text)] flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[var(--mv-accent)]" />
                  <span>Appearance & style</span>
                </h3>
                <p className="text-xs text-[var(--mv-muted)] mt-0.5">
                  Customize interface modes and typography
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAppearanceModal(false)}
                className="h-8 w-8 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] flex items-center justify-center transition-colors duration-150 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1. Theme Mode */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Theme mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleThemeChange("dark")}
                  className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-xs font-bold transition-colors duration-150 cursor-pointer ${
                    currentTheme === "dark"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Moon className="h-4 w-4" />
                  <span>Dark mode</span>
                  {currentTheme === "dark" && <Check className="h-3.5 w-3.5 ml-auto" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeChange("light")}
                  className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-xs font-bold transition-colors duration-150 cursor-pointer ${
                    currentTheme === "light"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Sun className="h-4 w-4" />
                  <span>Light mode</span>
                  {currentTheme === "light" && <Check className="h-3.5 w-3.5 ml-auto" />}
                </button>
              </div>
            </div>

            {/* 2. Typography & Fonts */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Typography & font
              </label>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleFontChange("helvetica")}
                  className={`w-full flex items-center justify-between rounded-lg border p-3 text-left transition-colors duration-150 cursor-pointer ${
                    currentFont === "helvetica"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold font-sans">Helvetica Neue</div>
                    <div className="text-[10px] text-[var(--mv-muted)]">Clean modern neo-grotesque</div>
                  </div>
                  {currentFont === "helvetica" && <Check className="h-4 w-4 text-[var(--mv-accent-deep)] shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleFontChange("babygirl")}
                  className={`w-full flex items-center justify-between rounded-lg border p-3 text-left transition-colors duration-150 cursor-pointer ${
                    currentFont === "babygirl"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold font-serif">212 + SF Pro</div>
                    <div className="text-[10px] text-[var(--mv-muted)]">Expressive editorial cinema display</div>
                  </div>
                  {currentFont === "babygirl" && <Check className="h-4 w-4 text-[var(--mv-accent-deep)] shrink-0" />}
                </button>
              </div>
            </div>

            {/* 3. Library Layout */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Library layout
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleLayoutChange("shelves")}
                  className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-xs font-bold transition-colors duration-150 cursor-pointer ${
                    currentLayout === "shelves"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <LayoutList className="h-4 w-4" />
                  <span>Shelves</span>
                  {currentLayout === "shelves" && <Check className="h-3.5 w-3.5 ml-auto" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleLayoutChange("classic")}
                  className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-xs font-bold transition-colors duration-150 cursor-pointer ${
                    currentLayout === "classic"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span>Classic Grid</span>
                  {currentLayout === "classic" && <Check className="h-3.5 w-3.5 ml-auto" />}
                </button>
              </div>
            </div>

            {/* Quick Testing Helper (Supabase Signed-In Users Only) */}
            {isRealSupabaseUser() && (
              <div className="space-y-1.5 pt-2">
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={async () => {
                    setIsSeeding(true);
                    setSeedStatus("");
                    try {
                      const count = await seedSampleLibrary();
                      setSeedStatus(`Seeded ${count} starter titles`);
                      window.dispatchEvent(
                        new CustomEvent("35mm:toast", {
                          detail: {
                            title: `Seeded ${count} sample titles`,
                            subtitle: "Saved to your cloud library",
                          },
                        })
                      );
                    } catch (err) {
                      setSeedStatus(err?.message || "Failed to seed titles");
                    } finally {
                      setIsSeeding(false);
                    }
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] py-2 text-xs font-semibold text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] transition-colors duration-150 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                  <span>{isSeeding ? "Seeding library..." : "Seed Sample Titles"}</span>
                </button>
                {seedStatus && (
                  <p className="text-center text-[10px] text-[var(--mv-muted)]">
                    {seedStatus}
                  </p>
                )}
              </div>
            )}

            {/* Session Sign Out */}
            {onLogout && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAppearanceModal(false);
                    onLogout();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] py-2 text-xs font-semibold text-[var(--mv-muted)] hover:border-red-500/40 hover:text-red-400 transition-colors duration-150 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            )}

            {/* Done Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowAppearanceModal(false)}
                className="h-8 px-4 w-full rounded-lg bg-[var(--mv-accent)] text-xs font-semibold text-[var(--mv-active-text)] shadow-xs hover:opacity-90 active:scale-95 transition-colors duration-150 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditModal && (
        <EditProfileModal
          isOpen={showEditModal}
          user={profileUser}
          onClose={() => setShowEditModal(false)}
          onLogout={onLogout}
          onSave={(updated) => {
            setSocialProfile((prev) => ({
              ...prev,
              ...updated,
            }));
          }}
        />
      )}
    </div>
  );
}
