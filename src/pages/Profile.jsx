import { useState, useEffect, useMemo, useRef } from "react";
import {
  Star,
  Film,
  Tv,
  BookOpen,
  Bookmark,
  Clock,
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

export default function Profile({ friendId, onBack, onNavigate, onViewUser, onOpenFusion, onOpenWrap }) {
  const [activeTab, setActiveTab] = useState("dna"); // 'dna' | 'favorites' (for mobile tab switcher)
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

          {/* Top-Left Circular Back Button if Viewing Friend */}
          {isFriendView && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Friends"
              title="Back to Friends"
              className="absolute top-3 left-3 z-10 h-[34px] w-[34px] rounded-full border border-white/20 bg-black/35 backdrop-blur-md text-white flex items-center justify-center transition-all hover:bg-black/50 hover:scale-105 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          {/* Top-Right Circular Action Icons (Own Profile) */}
          {isOwnProfile && (
            <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                aria-label="Edit Profile"
                title="Edit Profile"
                className="h-9 w-9 rounded-full border border-white/20 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none"
              >
                <Edit3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowAppearanceModal(true)}
                aria-label="Appearance & Styles"
                title="Appearance & Styles"
                className="h-9 w-9 rounded-full border border-white/20 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-sm cursor-pointer outline-none focus:outline-none"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Profile Details Bar */}
        <div className="relative -mt-10 px-4 pb-5 sm:-mt-12 sm:px-6 md:px-7 md:pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            {/* Avatar + Info */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-3.5 sm:gap-4">
              <div className="relative shrink-0">
                <img
                  src={profileUser.avatar}
                  alt={profileUser.name}
                  className="h-20 w-20 rounded-2xl border-4 border-[var(--mv-card)] object-cover shadow-xl sm:h-24 sm:w-24"
                  onError={(e) => {
                    e.target.src =
                      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                  }}
                />
              </div>

              <div className="mb-0.5 min-w-0 flex flex-col items-center sm:items-start">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-[var(--mv-text)] sm:text-2xl truncate">
                    {profileUser.name}
                  </h1>
                  {/* Archetype Personality Pill */}
                  <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mv-accent-deep)] shadow-xs">
                    {profileUser.archetype}
                  </span>
                </div>

                {/* Line 1: @handle + Follows you badge */}
                <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-[var(--mv-muted)]">
                  <span>{profileUser.handle || profileUser.username}</span>
                  {!isOwnProfile && profileUser.followsYou && (
                    <span className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--mv-muted)]">
                      Follows you
                    </span>
                  )}
                </div>

                {/* Line 2: Followers & Following kept together */}
                <div className="mt-1 flex items-center justify-center sm:justify-start gap-2 text-xs text-[var(--mv-muted)]">
                  <button
                    type="button"
                    onClick={() => {
                      setSocialModalTab("followers");
                      setShowSocialModal(true);
                    }}
                    className="font-medium text-[var(--mv-text)] transition-colors hover:text-[var(--mv-accent-deep)] hover:underline"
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
                    className="font-medium text-[var(--mv-text)] transition-colors hover:text-[var(--mv-accent-deep)] hover:underline"
                  >
                    <strong className="font-bold text-[var(--mv-text)] tabular-nums">
                      {profileUser.followingCount ?? 94}
                    </strong>{" "}
                    Following
                  </button>
                </div>

                {/* Bio text */}
                <p className="mt-1.5 line-clamp-2 max-w-xl text-xs text-[var(--mv-text)] sm:text-sm">
                  {profileUser.bio}
                </p>

                {/* 2026 Wrap Dedicated Full-Width Editorial CTA Strip */}
                {(isOwnProfile || isFriendWrapPublic(profileUser.id)) && (
                  <button
                    type="button"
                    onClick={() => onOpenWrap ? onOpenWrap(isOwnProfile ? undefined : profileUser.id) : onNavigate?.("Wrap")}
                    className="group mt-3 w-full flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-left transition-all hover:bg-rose-500/15 hover:border-rose-500/40 active:scale-[0.99] cursor-pointer outline-none focus:outline-none"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-7 w-7 rounded-lg bg-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                        <Film className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-[var(--mv-text)] group-hover:text-rose-500 transition-colors">
                          2026 Wrap
                        </span>
                        <span className="hidden sm:inline text-xs text-[var(--mv-muted)] ml-2">
                          · Your year in frames
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-xs font-semibold text-rose-500 shrink-0">
                      <span className="text-[11px] sm:hidden">View reel</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                )}

                {/* Mutual Followers Row if viewing another user */}
                {!isOwnProfile && mutualFollowers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSocialModalTab("mutuals");
                      setShowSocialModal(true);
                    }}
                    className="group mt-2.5 flex items-center justify-center sm:justify-start gap-2 text-left text-xs text-[var(--mv-muted)] transition-colors hover:text-[var(--mv-text)]"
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

            {/* Context-Aware Header Actions (Single Taste Alignment & Follow) */}
            <div className="w-full sm:w-auto">
              {isOwnProfile ? null : (
                <div className="flex items-center justify-center gap-2.5 w-full">
                  <button
                    type="button"
                    onClick={handleToggleFollow}
                    onMouseEnter={() => setIsHoveringFollow(true)}
                    onMouseLeave={() => setIsHoveringFollow(false)}
                    className={`flex-1 sm:flex-initial h-10 flex items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-semibold shadow-sm transition-all active:scale-95 whitespace-nowrap ${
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
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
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
                    className="flex-1 sm:flex-initial h-10 flex items-center justify-center gap-2 rounded-2xl border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-3.5 text-xs font-semibold text-[var(--mv-accent-deep)] shadow-xs transition-all hover:brightness-105 active:scale-95 whitespace-nowrap"
                  >
                    <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)] text-[var(--mv-accent-deep)]" />
                    <span>Compare Taste</span>
                    {activeFriend?.tasteMatch && (
                      <span className="rounded-full bg-[var(--mv-card)] px-2 py-0.5 text-[10px] font-bold text-[var(--mv-text)] tabular-nums shadow-xs">
                        {activeFriend.tasteMatch}% Match
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Compact Inline Metric Strip (Replaces giant stat blocks & separate tiles) */}
          <div className="mt-4 grid grid-cols-2 min-[480px]:grid-cols-3 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-0 sm:gap-y-2 border-t border-[var(--mv-border)]/60 pt-3 text-xs text-[var(--mv-muted)]">
            <div className="flex items-center gap-1.5 sm:pr-4">
              <Film className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.movies ?? 104}
              </span>
              <span>Movies</span>
            </div>
            <span className="hidden sm:inline text-[var(--mv-border)]">|</span>

            <div className="flex items-center gap-1.5 sm:px-4">
              <Tv className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.shows ?? 48}
              </span>
              <span>Series</span>
            </div>
            <span className="hidden sm:inline text-[var(--mv-border)]">|</span>

            <div className="flex items-center gap-1.5 sm:px-4">
              <BookOpen className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.books ?? 18}
              </span>
              <span>Books</span>
            </div>
            <span className="hidden sm:inline text-[var(--mv-border)]">|</span>

            <div className="flex items-center gap-1.5 sm:px-4">
              <Bookmark className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.manga ?? 14}
              </span>
              <span>Manga</span>
            </div>
            <span className="hidden sm:inline text-[var(--mv-border)]">|</span>

            <div className="flex items-center gap-1.5 sm:px-4">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.avgRating ?? "4.6"}
              </span>
              <span>Avg</span>
            </div>
            <span className="hidden sm:inline text-[var(--mv-border)]">|</span>

            <div className="flex items-center gap-1.5 sm:pl-4">
              <Clock className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
              <span className="font-bold tabular-nums text-[var(--mv-text)]">
                {profileUser.stats?.hoursTracked ?? 780}h
              </span>
              <span>Logged</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Desktop Side-by-Side Layout (lg:grid-cols-12 gap-6) */}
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
              <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-1 text-xs font-bold text-[var(--mv-accent-deep)] tabular-nums">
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
        {/* Compact Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-[var(--mv-border)] pb-2 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab("dna")}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all shrink-0 ${
              activeTab === "dna"
                ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-sm"
                : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Taste DNA</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("favorites")}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all shrink-0 ${
              activeTab === "favorites"
                ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-sm"
                : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            <span>Favourites ({favorites.length})</span>
          </button>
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
                <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-1 text-xs font-bold text-[var(--mv-accent-deep)] tabular-nums">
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
                className="w-full rounded-2xl bg-[var(--mv-accent)] py-2.5 text-xs font-bold text-[var(--mv-active-text)] shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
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
