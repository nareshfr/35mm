import { useState, useEffect, useMemo, useRef } from "react";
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
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Sun,
  Moon,
  X,
  Lock,
} from "lucide-react";
import { currentUser, allMedia, friendsList } from "../data/mockData";
import { getLibrary, subscribeLibrary, buildGenreChordMatrix } from "../services/libraryStore";
import {
  getProfile,
  getMutualFollowers,
  followUser,
  unfollowUser,
  subscribeSocial,
} from "../services/socialService";
import { isFriendWrapPublic } from "../services/wrapService";
import TasteChordDiagram from "../components/TasteChordDiagram";
import TasteFusionModal from "../components/TasteFusionModal";
import SocialFollowModal from "../components/SocialFollowModal";
import EditProfileModal from "../components/EditProfileModal";
import { openMediaDetail } from "../services/mediaDetails";

export default function Profile({ friendId, onBack, onNavigate, onViewUser, onOpenFusion, onOpenWrap, onLogout }) {
  const [activeTab, setActiveTab] = useState("dna"); // 'dna' | 'favorites' (for mobile tab switcher)
  const [tabPillStyle, setTabPillStyle] = useState({ left: 0, width: 0 });
  const tabRefs = useRef({});
  const tabsContainerRef = useRef(null);
  const [libraryItems, setLibraryItems] = useState(() => allMedia);
  const [showFusionModal, setShowFusionModal] = useState(false);
  const [socialProfile, setSocialProfile] = useState(null);
  const [mutualFollowers, setMutualFollowers] = useState([]);
  const [showSocialModal, setShowSocialModal] = useState(false);
  const [socialModalTab, setSocialModalTab] = useState("followers");
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAppearanceModal, setShowAppearanceModal] = useState(false);
  const [currentTheme, setCurrentTheme] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("mv-theme") || "dark" : "dark"));
  const [currentFont, setCurrentFont] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("mv-font") || "helvetica" : "helvetica"));
  const [isHoveringFollow, setIsHoveringFollow] = useState(false);
  const favCarouselRef = useRef(null);
  const mobileFavCarouselRef = useRef(null);

  useEffect(() => {
    const updatePill = () => {
      const currentTab = tabRefs.current[activeTab];
      const container = tabsContainerRef.current;
      if (currentTab && container) {
        const containerRect = container.getBoundingClientRect();
        const tabRect = currentTab.getBoundingClientRect();
        setTabPillStyle({
          left: tabRect.left - containerRect.left,
          width: tabRect.width,
        });
      }
    };
    updatePill();
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [activeTab]);

  const scrollFav = (direction, isMobile = false) => {
    const el = isMobile ? mobileFavCarouselRef.current : favCarouselRef.current;
    if (!el) return;
    const scrollAmount = el.clientWidth * 0.75;
    el.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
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

  const isOwnProfile = !friendId || friendId === currentUser.id;
  const activeFriend = !isOwnProfile ? friendsList.find((f) => f.id === friendId) : null;
  const isFriendView = Boolean(activeFriend);
  const baseUser = activeFriend ?? currentUser;

  const profileUser = useMemo(() => {
    return {
      ...baseUser,
      ...(socialProfile || {}),
      stats: {
        ...baseUser.stats,
        ...(socialProfile?.stats || {}),
      },
    };
  }, [baseUser, socialProfile]);

  const isNonFollowerOfPrivate = Boolean(
    profileUser.isPrivate && !isOwnProfile && !profileUser.isFollowing
  );

  useEffect(() => {
    let active = true;
    const targetId = friendId || currentUser.id;

    getProfile(targetId).then((prof) => {
      if (active && prof) {
        setSocialProfile(prof);
      }
    });

    if (friendId && friendId !== currentUser.id) {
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
        }
      });
      if (friendId && friendId !== currentUser.id) {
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
  }, [friendId]);

  useEffect(() => {
    let active = true;
    getLibrary().then((items) => {
      if (active && Array.isArray(items) && items.length > 0) {
        setLibraryItems(items);
      }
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
      return activeFriend?.favorites || allMedia;
    }
    return libraryItems;
  }, [isFriendView, activeFriend, libraryItems]);

  const chordData = useMemo(() => {
    return buildGenreChordMatrix(watchedItems, 7);
  }, [watchedItems]);

  // Favorites shelf
  const favorites = isFriendView
    ? (activeFriend?.favorites ?? activeFriend?.sharedFavorites ?? [])
    : allMedia.filter((m) => m.favorite);

  const handleToggleFollow = async () => {
    if (!profileUser?.id || isOwnProfile) return;
    const currentlyFollowing = Boolean(profileUser.isFollowing);

    // Optimistic state update
    setSocialProfile((prev) => ({
      ...prev,
      isFollowing: !currentlyFollowing,
      followersCount: Math.max(0, (prev?.followersCount || 100) + (currentlyFollowing ? -1 : 1)),
    }));

    if (currentlyFollowing) {
      await unfollowUser(profileUser.id);
    } else {
      await followUser(profileUser.id);
    }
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
          Followed by <strong className="font-semibold text-[var(--mv-text)]">{mutuals[0].name}</strong> (you follow)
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
    const remaining = mutuals.length - 2;
    return (
      <span>
        Followed by <strong className="font-semibold text-[var(--mv-text)]">{mutuals[0].name}</strong>,{" "}
        <strong className="font-semibold text-[var(--mv-text)]">{mutuals[1].name}</strong>, and{" "}
        <strong className="font-semibold text-[var(--mv-text)]">
          {remaining} other{remaining > 1 ? "s" : ""}
        </strong>{" "}
        you follow
      </span>
    );
  };

  const renderFavoriteCard = (media) => (
    <article
      key={media.id || media.title}
      onClick={() => openMediaDetail(media)}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] transition-all duration-300 hover:-translate-y-1 hover:border-[var(--mv-accent)] hover:shadow-xl"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/40">
        <img
          src={media.poster}
          alt={media.title}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-amber-300 backdrop-blur-md">
          <Star className="h-3 w-3 fill-amber-300" />
          <span className="tabular-nums">{media.rating}</span>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3">
        <div>
          <span className="rounded-md bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--mv-accent-deep)]">
            {media.category}
          </span>
          <h3 className="mt-1 line-clamp-1 text-xs font-semibold text-[var(--mv-text)] sm:text-sm">
            {media.title}
          </h3>
        </div>
        <p className="mt-1 text-[11px] text-[var(--mv-muted)] tabular-nums">
          {media.year}
        </p>
      </div>
    </article>
  );

  const totalLogged =
    profileUser.stats?.total ??
    (((profileUser.stats?.movies ?? 0) +
      (profileUser.stats?.shows ?? 0) +
      (profileUser.stats?.books ?? 0) +
      (profileUser.stats?.manga ?? 0)) ||
      142);

  return (
    <div className="space-y-6 pt-0 sm:pt-2 md:pt-4">
      {/* 1. Profile Banner Header (Full-bleed on mobile, rounded card on desktop) */}
      <div className="relative overflow-hidden -mx-4 sm:-mx-6 md:mx-0 rounded-none bg-transparent shadow-none border-0 md:rounded-3xl md:border md:border-[var(--mv-border)] md:bg-[var(--mv-card)] md:shadow-md">
        {/* Landscape Banner with Atmospheric Gradient Fade */}
        <div className="relative h-28 sm:h-36 lg:h-44 w-full overflow-hidden bg-black/40">
          <img
            src={profileUser.banner}
            alt="Profile cover"
            className="h-full w-full object-cover"
            onError={(e) => {
              e.target.src =
                "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80";
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--mv-bg)] via-[var(--mv-bg)]/40 to-transparent md:from-[var(--mv-card)] md:via-[var(--mv-card)]/40 md:to-transparent" />

          {/* Top Identity / Navigation Bar inside Banner */}
          <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between pointer-events-none">
            {/* Top-Left: Back button (if friend) + @handle */}
            <div className="flex items-center gap-2 pointer-events-auto">
              {isFriendView && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to Friends"
                  title="Back to Friends"
                  className="h-7 w-7 rounded-full border border-white/20 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
              )}
              <span className="font-bold text-sm text-white drop-shadow-md tracking-tight flex items-center gap-1 md:hidden">
                <span>{profileUser.handle || profileUser.username}</span>
                {profileUser.isPrivate && <Lock className="h-3 w-3 text-white/90" />}
              </span>
            </div>

            {/* Top-Right Circular Action Icons (Own Profile) */}
            {isOwnProfile && (
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => setShowEditModal(true)}
                  aria-label="Edit Profile"
                  title="Edit Profile"
                  className="h-7 w-7 rounded-full border border-white/20 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAppearanceModal(true)}
                  aria-label="Appearance & Styles"
                  title="Appearance & Styles"
                  className="h-7 w-7 rounded-full border border-white/20 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Profile Details Container */}
        <div className="relative -mt-10 px-4 pb-5 sm:-mt-12 sm:px-6 md:px-7 md:pb-6">
          {/* Mobile Header Layout (< md) — Instagram-Inspired Compact Header */}
          <div className="md:hidden">
            {/* Left Avatar + Right Stats Row */}
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <img
                  src={profileUser.avatar}
                  alt={profileUser.name}
                  className="h-[76px] w-[76px] rounded-2xl border-4 border-[var(--mv-bg)] object-cover shadow-xl"
                  onError={(e) => {
                    e.target.src =
                      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                  }}
                />
              </div>

              {/* Right of Avatar: 3 crisp stacked stat columns */}
              <div className="flex-1 flex items-center justify-around text-center">
                <div className="flex flex-col items-center">
                  <span className="text-base font-bold text-[var(--mv-text)] tabular-nums">
                    {totalLogged}
                  </span>
                  <span className="text-[11px] text-[var(--mv-muted)]">Logged</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSocialModalTab("followers");
                    setShowSocialModal(true);
                  }}
                  className="flex flex-col items-center cursor-pointer transition-opacity hover:opacity-80 outline-none"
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
                  className="flex flex-col items-center cursor-pointer transition-opacity hover:opacity-80 outline-none"
                >
                  <span className="text-base font-bold text-[var(--mv-text)] tabular-nums">
                    {profileUser.followingCount ?? 94}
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
                  <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mv-accent-deep)] shadow-xs">
                    {profileUser.archetype.trim()}
                  </span>
                )}
                {profileUser.isPrivate && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--mv-muted)] shadow-xs"
                    title="Private Account"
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
                  className="group mt-2.5 flex items-center gap-2 text-left text-xs text-[var(--mv-muted)] transition-colors hover:text-[var(--mv-text)]"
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
                /* Own Profile: Compact 2026 Wrap slim bar */
                <button
                  type="button"
                  onClick={() => (onOpenWrap ? onOpenWrap(undefined) : onNavigate?.("Wrap"))}
                  className="group mt-3 w-full flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-left transition-all hover:bg-rose-500/15 hover:border-rose-500/40 active:scale-[0.99] cursor-pointer outline-none focus:outline-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-lg bg-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                      <Film className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-xs font-bold text-[var(--mv-text)] group-hover:text-rose-500 transition-colors">
                      2026 Wrap
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-xs font-semibold text-rose-500 shrink-0">
                    <span className="text-[11px]">View reel</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              ) : (
                /* Friend Profile: Horizontal 2-button row + compact 2026 Wrap strip */
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      onMouseEnter={() => setIsHoveringFollow(true)}
                      onMouseLeave={() => setIsHoveringFollow(false)}
                      className={`h-8 px-3 text-xs font-medium rounded-full flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
                        profileUser.isFollowing
                          ? isHoveringFollow
                            ? "border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                            : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-rose-400"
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
                        className="h-8 px-3 text-xs font-medium rounded-full flex items-center justify-center gap-1.5 border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs transition-all hover:brightness-105 active:scale-95 whitespace-nowrap cursor-pointer"
                      >
                        <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)] text-[var(--mv-accent-deep)]" />
                        <span>Compare Taste</span>
                        {activeFriend?.tasteMatch && (
                          <span className="ml-1 rounded-full bg-[var(--mv-card)] px-1.5 py-0.2 text-[10px] font-bold text-[var(--mv-text)] tabular-nums shadow-xs">
                            {activeFriend.tasteMatch}%
                          </span>
                        )}
                      </button>
                    )}
                  </div>

                  {!isNonFollowerOfPrivate && isFriendWrapPublic(profileUser.id) && (
                    <button
                      type="button"
                      onClick={() => (onOpenWrap ? onOpenWrap(profileUser.id) : onNavigate?.("Wrap"))}
                      className="group w-full flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-left transition-all hover:bg-rose-500/15 hover:border-rose-500/40 active:scale-[0.99] cursor-pointer outline-none focus:outline-none"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-7 w-7 rounded-lg bg-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                          <Film className="h-3.5 w-3.5" />
                        </div>
                        <span className="text-xs font-bold text-[var(--mv-text)] group-hover:text-rose-500 transition-colors">
                          2026 Wrap
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-xs font-semibold text-rose-500 shrink-0">
                        <span className="text-[11px]">View reel</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Header Layout (md: and up) — Left info + Right 2026 Wrap */}
          <div className="hidden md:flex md:items-start md:justify-between gap-6">
            {/* Left: Avatar + Details */}
            <div className="flex items-start gap-5 min-w-0 flex-1">
              <div className="relative shrink-0">
                <img
                  src={profileUser.avatar}
                  alt={profileUser.name}
                  className="h-24 w-24 rounded-2xl border-4 border-[var(--mv-card)] object-cover shadow-xl"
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
                    <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mv-accent-deep)] shadow-xs">
                      {profileUser.archetype.trim()}
                    </span>
                  )}
                  {profileUser.isPrivate && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--mv-muted)] shadow-xs"
                      title="Private Account"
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
                <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--mv-muted)]">
                  <button
                    type="button"
                    onClick={() => {
                      setSocialModalTab("followers");
                      setShowSocialModal(true);
                    }}
                    className="font-medium text-[var(--mv-text)] transition-colors hover:text-[var(--mv-accent-deep)] hover:underline cursor-pointer"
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
                    className="font-medium text-[var(--mv-text)] transition-colors hover:text-[var(--mv-accent-deep)] hover:underline cursor-pointer"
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
                    className="group mt-2.5 flex items-center gap-2 text-left text-xs text-[var(--mv-muted)] transition-colors hover:text-[var(--mv-text)]"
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

            {/* Right: Anchored Actions / 2026 Wrap */}
            <div className="shrink-0 flex items-center gap-3 self-center">
              {isOwnProfile ? (
                /* Own Profile Desktop: Sleek tactile card button on right */
                <button
                  type="button"
                  onClick={() => (onOpenWrap ? onOpenWrap(undefined) : onNavigate?.("Wrap"))}
                  className="group flex items-center gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-left transition-all hover:bg-rose-500/15 hover:border-rose-500/40 hover:scale-[1.02] active:scale-98 shadow-sm cursor-pointer outline-none focus:outline-none"
                >
                  <div className="h-9 w-9 rounded-xl bg-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                    <Film className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-[var(--mv-text)] group-hover:text-rose-500 transition-colors">
                        2026 Wrap
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-rose-500 transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <p className="text-[11px] text-[var(--mv-muted)]">
                      View reel →
                    </p>
                  </div>
                </button>
              ) : (
                /* Friend Profile Desktop: Paired cleanly together on right */
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleToggleFollow}
                    onMouseEnter={() => setIsHoveringFollow(true)}
                    onMouseLeave={() => setIsHoveringFollow(false)}
                    className={`h-8 px-4 text-xs font-medium rounded-full flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
                      profileUser.isFollowing
                        ? isHoveringFollow
                          ? "border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                          : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-rose-400"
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
                      className="h-8 px-4 text-xs font-medium rounded-full flex items-center justify-center gap-1.5 border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs transition-all hover:brightness-105 active:scale-95 whitespace-nowrap cursor-pointer"
                    >
                      <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)] text-[var(--mv-accent-deep)]" />
                      <span>Compare Taste</span>
                      {activeFriend?.tasteMatch && (
                        <span className="ml-1 rounded-full bg-[var(--mv-card)] px-1.5 py-0.2 text-[10px] font-bold text-[var(--mv-text)] tabular-nums shadow-xs">
                          {activeFriend.tasteMatch}%
                        </span>
                      )}
                    </button>
                  )}

                  {!isNonFollowerOfPrivate && isFriendWrapPublic(profileUser.id) && (
                    <button
                      type="button"
                      onClick={() => (onOpenWrap ? onOpenWrap(profileUser.id) : onNavigate?.("Wrap"))}
                      className="group flex items-center gap-2 rounded-full border border-rose-500/25 bg-rose-500/10 px-3.5 py-1.5 text-xs font-semibold text-[var(--mv-text)] transition-all hover:bg-rose-500/15 hover:border-rose-500/40 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none whitespace-nowrap"
                    >
                      <Film className="h-3.5 w-3.5 text-rose-500" />
                      <span>2026 Wrap</span>
                      <ArrowRight className="h-3 w-3 text-rose-500 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4-Format Breakdown: Tight borderless wrapping inline strip */}
          <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--mv-muted)]">
            <div className="flex items-center gap-1">
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.movies ?? 78}
              </span>
              <span>Movies</span>
            </div>
            <span>·</span>

            <div className="flex items-center gap-1">
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.shows ?? 26}
              </span>
              <span>Series</span>
            </div>
            <span>·</span>

            <div className="flex items-center gap-1">
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.books ?? 22}
              </span>
              <span>Books</span>
            </div>
            <span>·</span>

            <div className="flex items-center gap-1">
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.manga ?? 16}
              </span>
              <span>Manga</span>
            </div>
            <span>·</span>

            <div className="flex items-center gap-1">
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.avgRating ?? "4.4"}
              </span>
              <span>Avg</span>
            </div>
            <span>·</span>

            <div className="flex items-center gap-1">
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.hoursTracked ?? 640}h
              </span>
              <span>Logged</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Main Profile Content: Locked Private State if private and non-follower; otherwise Taste DNA & Favourites */}
      {isNonFollowerOfPrivate ? (
        <section className="rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-10 sm:p-14 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] shadow-xs">
            <Lock className="h-6 w-6 text-[var(--mv-muted)]" />
          </div>
          <h2 className="mt-4 text-base sm:text-lg font-bold text-[var(--mv-text)]">
            This Account is Private
          </h2>
          <p className="mt-1.5 max-w-sm mx-auto text-xs text-[var(--mv-muted)] leading-relaxed">
            Follow <strong className="text-[var(--mv-text)]">{profileUser.name}</strong> to view their Taste DNA matrix, All-Time Favourites, and library entries.
          </p>
        </section>
      ) : (
        <>
          {/* Desktop Side-by-Side Layout (lg:grid-cols-12 gap-6) */}
          <div className="hidden lg:grid lg:grid-cols-12 lg:gap-6 items-start">
            {/* Left Column (5 cols): Taste DNA Distribution */}
            <section className="lg:col-span-5 rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--mv-border)]/60 pb-3">
                <div>
                  <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                    Genre Co-Occurrence Matrix
                  </span>
                  <h2 className="mt-1 text-base font-bold text-[var(--mv-text)]">
                    Taste DNA Distribution
                  </h2>
                </div>
                <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--mv-accent-deep)]">
                  {profileUser.primaryMedium || "Movies & Shows"}
                </span>
              </div>
              <div className="mt-4 flex flex-col items-center">
                <TasteChordDiagram
                  chordData={chordData}
                  onExplore={() => onNavigate?.("My Library")}
                />
              </div>
            </section>

            {/* Right Column (7 cols): All-Time Favourites Carousel */}
            <section className="lg:col-span-7 rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-[var(--mv-border)]/60 pb-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--mv-text)]">
                    All-Time Favourites
                  </h2>
                  <p className="text-xs text-[var(--mv-muted)]">
                    Cornerstone titles rated 4.8★ and higher
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-1 text-xs font-bold text-[var(--mv-accent-deep)] tabular-nums whitespace-nowrap shrink-0">
                    {favorites.length} Titles
                  </span>
                  <div className="flex items-center gap-1 ml-1">
                    <button
                      type="button"
                      onClick={() => scrollFav("left")}
                      aria-label="Previous favourites"
                      className="h-7 w-7 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)] flex items-center justify-center transition-all active:scale-95 outline-none cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollFav("right")}
                      aria-label="Next favourites"
                      className="h-7 w-7 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)] flex items-center justify-center transition-all active:scale-95 outline-none cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
              <div
                ref={favCarouselRef}
                className="mt-4 flex gap-3.5 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory py-1 px-0.5"
              >
                {favorites.map((media) => (
                  <div key={media.id || media.title} className="w-36 sm:w-40 md:w-44 shrink-0 snap-start">
                    {renderFavoriteCard(media)}
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* 3. Mobile / Tablet Tabbed Layout (lg:hidden) */}
          <div className="lg:hidden space-y-4">
            {/* Compact Tab Switcher with smooth sliding spring pill */}
            <div className="flex items-center border-b border-[var(--mv-border)] pb-2 overflow-x-auto scrollbar-none">
              <div
                ref={tabsContainerRef}
                className="relative inline-flex items-center rounded-full p-1 border border-[var(--mv-border)] bg-[var(--mv-bg)]"
              >
                {/* Sliding active pill indicator with cubic-bezier(0.34, 1.35, 0.64, 1) */}
                <div
                  className="absolute top-1 bottom-1 left-0 rounded-full bg-[var(--mv-accent)] shadow-sm pointer-events-none"
                  style={{
                    transform: `translateX(${tabPillStyle.left}px)`,
                    width: `${tabPillStyle.width}px`,
                    transition:
                      "transform 320ms cubic-bezier(0.34, 1.35, 0.64, 1), width 320ms cubic-bezier(0.34, 1.35, 0.64, 1)",
                  }}
                />

                <button
                  ref={(el) => {
                    if (el) tabRefs.current["dna"] = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab("dna")}
                  className={`relative z-10 flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors duration-200 shrink-0 cursor-pointer ${
                    activeTab === "dna"
                      ? "text-[var(--mv-active-text)]"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Taste DNA</span>
                </button>

                <button
                  ref={(el) => {
                    if (el) tabRefs.current["favorites"] = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab("favorites")}
                  className={`relative z-10 flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors duration-200 shrink-0 cursor-pointer ${
                    activeTab === "favorites"
                      ? "text-[var(--mv-active-text)]"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Heart className="h-3.5 w-3.5" />
                  <span>Favourites ({favorites.length})</span>
                </button>
              </div>
            </div>

            {/* Mobile Tab Content */}
            {activeTab === "dna" ? (
              <section className="rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-4 sm:p-5 shadow-sm">
                <div className="flex flex-col gap-1.5 border-b border-[var(--mv-border)]/60 pb-3">
                  <span className="w-fit rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                    Genre Co-Occurrence Matrix
                  </span>
                  <h2 className="text-base font-bold text-[var(--mv-text)]">
                    {profileUser.name}'s Taste DNA Distribution
                  </h2>
                </div>
                <div className="mt-4 flex flex-col items-center">
                  <TasteChordDiagram
                    chordData={chordData}
                    onExplore={() => onNavigate?.("My Library")}
                  />
                </div>
              </section>
            ) : (
              <section className="rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-4 sm:p-5 shadow-sm">
                <div className="flex items-center justify-between border-b border-[var(--mv-border)]/60 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-[var(--mv-text)]">
                      {profileUser.name}'s Favourites
                    </h2>
                    <p className="text-xs text-[var(--mv-muted)]">
                      Cornerstone titles rated 4.8★ and higher
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-1 text-xs font-bold text-[var(--mv-accent-deep)] tabular-nums whitespace-nowrap shrink-0">
                      {favorites.length} Titles
                    </span>
                    <div className="flex items-center gap-1 ml-1">
                      <button
                        type="button"
                        onClick={() => scrollFav("left", true)}
                        aria-label="Previous favourites"
                        className="h-7 w-7 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)] flex items-center justify-center transition-all active:scale-95 outline-none cursor-pointer"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollFav("right", true)}
                        aria-label="Next favourites"
                        className="h-7 w-7 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)] flex items-center justify-center transition-all active:scale-95 outline-none cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
                <div
                  ref={mobileFavCarouselRef}
                  className="mt-4 flex gap-3 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory py-1 px-0.5"
                >
                  {favorites.map((media) => (
                    <div key={media.id || media.title} className="w-32 sm:w-36 shrink-0 snap-start">
                      {renderFavoriteCard(media)}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </>
      )}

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
            className="w-full max-w-sm rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 sm:p-6 shadow-2xl space-y-5"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--mv-border)]/60 pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--mv-text)] flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[var(--mv-accent)]" />
                  <span>Appearance & Style</span>
                </h3>
                <p className="text-xs text-[var(--mv-muted)] mt-0.5">
                  Customize interface modes and typography
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAppearanceModal(false)}
                className="h-8 w-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] flex items-center justify-center transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1. Theme Mode */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Theme Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleThemeChange("dark")}
                  className={`flex items-center justify-center gap-2 rounded-2xl border p-3 text-xs font-bold transition-all cursor-pointer ${
                    currentTheme === "dark"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Moon className="h-4 w-4" />
                  <span>Dark Mode</span>
                  {currentTheme === "dark" && <Check className="h-3.5 w-3.5 ml-auto" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeChange("light")}
                  className={`flex items-center justify-center gap-2 rounded-2xl border p-3 text-xs font-bold transition-all cursor-pointer ${
                    currentTheme === "light"
                      ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Sun className="h-4 w-4" />
                  <span>Light Mode</span>
                  {currentTheme === "light" && <Check className="h-3.5 w-3.5 ml-auto" />}
                </button>
              </div>
            </div>

            {/* 2. Typography & Fonts */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Typography & Font
              </label>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleFontChange("helvetica")}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-all cursor-pointer ${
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
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-all cursor-pointer ${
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

            {/* Done Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowAppearanceModal(false)}
                className="h-7 px-3 w-full rounded-full bg-[var(--mv-accent)] text-xs font-medium text-[var(--mv-active-text)] shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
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
