import { useState, useEffect, useMemo, useRef } from "react";
import {
  Search,
  Flame,
  X,
  Lock,
} from "lucide-react";
import {
  getSocialDirectory,
  getIncomingFollowRequests,
  acceptFollowRequest,
  declineFollowRequest,
  followUser,
  unfollowUser,
  subscribeSocial,
  buildCircleItemsFromUsers,
} from "../services/socialService";
import { isRealSupabaseUser } from "../services/authService";
import { getLibrary, subscribeLibrary } from "../services/libraryStore";
import {
  getFriendLibraryItems,
  getTasteMatchViewerId,
  resolveFriendMatch,
  subscribeTasteMatchUpdates,
} from "../services/tasteMatchService";
import { openMediaDetail } from "../services/mediaDetails";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import TasteFusionModal from "../components/TasteFusionModal";
import FadeScrollRail from "../components/FadeScrollRail";
import CinemaLoader from "../components/CinemaLoader";

const FALLBACK_AVATAR =
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
const FALLBACK_POSTER =
  "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
const FALLBACK_CIRCLE_POSTER =
  "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";

export default function Friends({ onViewFriend, onNavigate, onOpenFusion }) {
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState("all"); // 'all' | 'following' | 'suggested'
  const [activeFusion, setActiveFusion] = useState(null);
  const [hoveredFollowId, setHoveredFollowId] = useState(null);
  const [followRequests, setFollowRequests] = useState([]);
  const [showRequestsPopover, setShowRequestsPopover] = useState(false);
  const requestsRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);
  const [myLibrary, setMyLibrary] = useState([]);
  const [hasLoadedLibrary, setHasLoadedLibrary] = useState(false);
  const [matchRevision, setMatchRevision] = useState(0);
  const [directory, setDirectory] = useState({
    following: [],
    suggested: [],
    all: [],
  });

  useEffect(() => {
    let active = true;

    const load = () => {
      Promise.all([getSocialDirectory(), getIncomingFollowRequests()])
        .then(([data, requests]) => {
          if (!active) return;
          if (data) setDirectory(data);
          setFollowRequests(Array.isArray(requests) ? requests : []);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    };

    const loadMyLib = () => {
      getLibrary()
        .then((items) => {
          if (active && Array.isArray(items)) setMyLibrary(items);
        })
        .finally(() => {
          if (active) setHasLoadedLibrary(true);
        });
    };

    load();
    loadMyLib();
    const unsubscribeSocial = subscribeSocial(load);
    const unsubscribeLib = subscribeLibrary(loadMyLib);
    const unsubscribeMatch = subscribeTasteMatchUpdates(() => {
      if (active) setMatchRevision((r) => r + 1);
    });

    return () => {
      active = false;
      unsubscribeSocial();
      unsubscribeLib();
      unsubscribeMatch();
    };
  }, []);

  useEffect(() => {
    if (!showRequestsPopover || followRequests.length === 0) return;

    const handleClickOutside = (event) => {
      if (requestsRef.current && !requestsRef.current.contains(event.target)) {
        setShowRequestsPopover(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setShowRequestsPopover(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showRequestsPopover, followRequests.length]);

  const handleToggleFollow = async (person) => {
    if (!person?.id) return;
    const wasFollowing = Boolean(person.isFollowing);
    const wasRequested = Boolean(person.isRequested || person.followStatus === "pending");

    if (wasFollowing || wasRequested) {
      setDirectory((prev) => {
        const updatedPerson = {
          ...person,
          isFollowing: false,
          isRequested: false,
          followStatus: null,
          isMutual: false,
        };
        return {
          following: prev.following.filter((u) => u.id !== person.id),
          suggested: [updatedPerson, ...prev.suggested.filter((u) => u.id !== person.id)],
          all: prev.all.map((u) => (u.id === person.id ? updatedPerson : u)),
        };
      });
      await unfollowUser(person.id);
      return;
    }

    const willRequest = Boolean(person.isPrivate);
    setDirectory((prev) => {
      const updatedPerson = {
        ...person,
        isFollowing: !willRequest,
        isRequested: willRequest,
        followStatus: willRequest ? "pending" : "accepted",
        isMutual: !willRequest && person.followsYou,
      };

      if (willRequest) {
        return {
          ...prev,
          suggested: prev.suggested.map((u) => (u.id === person.id ? updatedPerson : u)),
          all: prev.all.map((u) => (u.id === person.id ? updatedPerson : u)),
        };
      }
      return {
        following: [...prev.following.filter((u) => u.id !== person.id), updatedPerson],
        suggested: prev.suggested.filter((u) => u.id !== person.id),
        all: prev.all.map((u) => (u.id === person.id ? updatedPerson : u)),
      };
    });

    await followUser(person.id);
  };

  const handleAcceptRequest = async (reqUser) => {
    setFollowRequests((prev) => {
      const next = prev.filter((r) => r.id !== reqUser.id);
      if (next.length === 0) setShowRequestsPopover(false);
      return next;
    });
    await acceptFollowRequest(reqUser.id);
  };

  const handleDeclineRequest = async (reqUser) => {
    setFollowRequests((prev) => {
      const next = prev.filter((r) => r.id !== reqUser.id);
      if (next.length === 0) setShowRequestsPopover(false);
      return next;
    });
    await declineFollowRequest(reqUser.id);
  };

  const viewerId = getTasteMatchViewerId();

  const syncedDirectory = useMemo(() => {
    void matchRevision;
    const decorate = (u) => {
      const isLocked = Boolean(
        u.isPrivate && !u.isFollowing && u.followStatus !== "accepted"
      );
      if (isLocked) {
        return { ...u, tasteMatch: null, sharedFavorites: [], sharedCount: 0 };
      }
      if (!hasLoadedLibrary) return u;
      const theirLib = getFriendLibraryItems(u);
      const resolved = resolveFriendMatch({
        currentUserId: viewerId,
        otherUserId: u.id,
        myLib: myLibrary,
        theirLib,
      });
      return {
        ...u,
        tasteMatch: resolved.score,
        topGenres:
          Array.isArray(u.topGenres) && u.topGenres.length > 0
            ? u.topGenres
            : resolved.topGenres,
        sharedFavorites:
          u.isRealUser || myLibrary.length === 0
            ? resolved.sharedTitles
            : u.sharedFavorites?.length
            ? u.sharedFavorites
            : resolved.sharedTitles,
        sharedCount:
          u.isRealUser || myLibrary.length === 0
            ? resolved.sharedCount
            : u.sharedCount ?? resolved.sharedCount,
      };
    };

    return {
      following: (directory.following || []).map(decorate),
      suggested: (directory.suggested || []).map(decorate),
      all: (directory.all || []).map(decorate),
    };
  }, [directory, hasLoadedLibrary, myLibrary, viewerId, matchRevision]);

  const filteredFollowing = useMemo(() => {
    if (!search.trim()) return syncedDirectory.following;
    const q = search.toLowerCase();
    return syncedDirectory.following.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        (u.archetype && u.archetype.toLowerCase().includes(q)) ||
        (u.topGenres && u.topGenres.some((g) => g.toLowerCase().includes(q)))
    );
  }, [syncedDirectory.following, search]);

  const filteredSuggested = useMemo(() => {
    if (!search.trim()) return syncedDirectory.suggested;
    const q = search.toLowerCase();
    return syncedDirectory.suggested.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        (u.archetype && u.archetype.toLowerCase().includes(q)) ||
        (u.topGenres && u.topGenres.some((g) => g.toLowerCase().includes(q)))
    );
  }, [syncedDirectory.suggested, search]);

  const circleItems = useMemo(() => {
    const isSignedIn = isRealSupabaseUser();
    const followed = isSignedIn
      ? syncedDirectory.following || []
      : syncedDirectory.following && syncedDirectory.following.length > 0
      ? syncedDirectory.following
      : syncedDirectory.all || [];

    return buildCircleItemsFromUsers(followed, { limit: 10 });
  }, [syncedDirectory.following, syncedDirectory.all]);

  const topFusionFriend = useMemo(() => {
    const pool =
      syncedDirectory.following?.length > 0
        ? syncedDirectory.following
        : syncedDirectory.all || [];
    const unlocked = pool.filter(
      (u) => !(u.isPrivate && !u.isFollowing && u.followStatus !== "accepted")
    );
    if (unlocked.length === 0) return null;
    return [...unlocked].sort((a, b) => (b.tasteMatch ?? -1) - (a.tasteMatch ?? -1))[0];
  }, [syncedDirectory.following, syncedDirectory.all]);

  const getConnectionContext = (person) => {
    if (person.isFollowing) return null;

    const friends = person.mutualFriends || [];
    let friendText = "";
    if (friends.length === 1) {
      friendText = `Followed by ${friends[0].name}`;
    } else if (friends.length === 2) {
      friendText = `Followed by ${friends[0].name} & ${friends[1].name}`;
    } else if (friends.length > 2) {
      friendText = `Followed by ${friends[0].name} & ${friends.length - 1} others`;
    }

    if (person.followsYou && friendText) {
      return `Follows you · ${friendText}`;
    }
    if (person.followsYou) {
      return "Follows you";
    }
    if (friendText) {
      return friendText;
    }
    return "Suggested for you";
  };

  const renderPersonCard = (person) => {
    const connectionContext = getConnectionContext(person);
    const isHovered = hoveredFollowId === person.id;
    const isLockedPrivate = Boolean(
      person.isPrivate && !person.isFollowing && person.followStatus !== "accepted"
    );
    const safeAvatar = sanitizeImageUrl(person.avatar) || FALLBACK_AVATAR;

    return (
      <article
        key={person.id}
        onClick={() => onViewFriend?.(person.id)}
        className="group relative flex cursor-pointer flex-col justify-between py-3 px-1 md:p-4 md:rounded-2xl md:border md:border-[var(--mv-border)] md:bg-[var(--mv-card)] md:shadow-xs transition-all duration-200 hover:bg-black/5 dark:hover:bg-white/5 md:hover:-translate-y-0.5 md:hover:border-[var(--mv-accent)] lg:col-span-4 w-full min-w-0"
      >
        {/* MOBILE VIEW (< md): Ultra-compact editorial list row (~64px height) */}
        <div className="flex md:hidden items-center justify-between gap-3 w-full">
          {/* Left: 40px Avatar + Name on line 1, @handle · 94% on line 2 */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative shrink-0">
              <img
                src={safeAvatar}
                alt={person.name}
                className="h-10 w-10 rounded-full border border-[var(--mv-border)] object-cover shadow-xs"
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_AVATAR;
                }}
              />
            </div>

            <div className="min-w-0">
              {/* Line 1: Name */}
              <h3 className="truncate text-sm font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
                {person.name}
              </h3>

              {/* Line 2: @handle · 94% */}
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs">
                <span className="truncate text-[11px] text-[var(--mv-muted)]">
                  {person.handle}
                </span>
                <span className="text-[var(--mv-muted)]/50 text-[10px]">·</span>
                {isLockedPrivate ? (
                  <span className="inline-flex items-center gap-1 shrink-0 text-[11px] font-medium text-[var(--mv-muted)]">
                    <Lock className="h-2.5 w-2.5" />
                    <span>Private</span>
                  </span>
                ) : (
                  <span className="shrink-0 font-bold text-[var(--mv-accent-deep)] tabular-nums text-xs">
                    {person.tasteMatch !== null && person.tasteMatch !== undefined
                      ? `${person.tasteMatch}%`
                      : "—%"}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Sleek rectilinear (non-capsule) Follow / Follow Back + Taste Fusion button */}
          <div className="flex items-center gap-1.5 shrink-0">
            {person.isFollowing ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-6 px-2.5 rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-muted)] hover:text-[var(--mv-text)] text-[11px] font-medium transition-colors duration-150 active:scale-95 shrink-0 inline-flex items-center justify-center cursor-pointer"
              >
                Following
              </button>
            ) : person.isRequested || person.followStatus === "pending" ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-6 px-2.5 rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-muted)] hover:border-rose-400 hover:text-rose-500 text-[11px] font-medium transition-colors duration-150 active:scale-95 shrink-0 inline-flex items-center justify-center cursor-pointer"
              >
                Requested
              </button>
            ) : person.followsYou ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-6 px-2.5 rounded-md bg-[var(--mv-accent)] text-[var(--mv-active-text)] text-[11px] font-semibold shadow-2xs hover:opacity-90 active:scale-95 transition-colors duration-150 shrink-0 inline-flex items-center justify-center cursor-pointer"
              >
                Follow Back
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-6 px-2.5 rounded-md border border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-text)] hover:border-[var(--mv-accent)] text-[11px] font-semibold transition-colors duration-150 active:scale-95 shrink-0 inline-flex items-center justify-center cursor-pointer"
              >
                + Follow
              </button>
            )}

            {!isLockedPrivate && (
              <button
                type="button"
                title="Taste Fusion"
                aria-label="Taste Fusion"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenFusion) {
                    onOpenFusion(person.id);
                  } else if (onNavigate) {
                    onNavigate("Taste Fusion");
                  } else {
                    setActiveFusion(person);
                  }
                }}
                className="h-6 w-6 rounded-md border border-[var(--mv-accent)]/20 bg-[var(--mv-accent-bg)] flex items-center justify-center text-[var(--mv-accent-deep)] hover:brightness-105 active:scale-95 transition-colors duration-150 shrink-0 cursor-pointer"
              >
                <Flame className="h-3 w-3 fill-[var(--mv-accent-deep)]" />
              </button>
            )}
          </div>
        </div>

        {/* DESKTOP VIEW (md:flex): Unchanged 3-column card grid */}
        <div className="hidden md:flex flex-col justify-between flex-1">
          <div>
            {/* Top Row: Avatar + Name + Handle + Action Button */}
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative shrink-0">
                  <img
                    src={safeAvatar}
                    alt={person.name}
                    className="h-11 w-11 rounded-full border border-[var(--mv-border)] object-cover shadow-xs"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_AVATAR;
                    }}
                  />
                </div>

                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-[var(--mv-text)] transition-colors duration-150 group-hover:text-[var(--mv-accent-deep)]">
                    {person.name}
                  </h3>
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="truncate text-[11px] text-[var(--mv-muted)]">
                      {person.handle}
                    </span>
                    {person.isMutual && (
                      <span className="rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mv-accent-deep)]">
                        Mutual
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Follow Button */}
              <div className="shrink-0">
                {person.isFollowing ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    onMouseEnter={() => setHoveredFollowId(person.id)}
                    onMouseLeave={() => setHoveredFollowId(null)}
                    className={`h-7 px-3 text-xs font-medium rounded-md inline-flex items-center justify-center transition-colors duration-150 active:scale-95 cursor-pointer ${
                      isHovered
                        ? "border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                        : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-rose-400"
                    }`}
                  >
                    {isHovered ? "Unfollow" : "Following"}
                  </button>
                ) : person.isRequested || person.followStatus === "pending" ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    className="h-7 px-3 text-xs font-medium rounded-md inline-flex items-center justify-center border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:border-rose-400 hover:text-rose-500 transition-colors duration-150 active:scale-95 cursor-pointer"
                  >
                    Requested
                  </button>
                ) : person.followsYou ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    className="h-7 px-3 text-xs font-medium rounded-md inline-flex items-center justify-center bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs transition-colors duration-150 hover:opacity-90 active:scale-95 cursor-pointer"
                  >
                    Follow Back
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    className="h-7 px-3 text-xs font-medium rounded-md inline-flex items-center justify-center border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] transition-colors duration-150 hover:border-[var(--mv-accent)] hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] active:scale-95 cursor-pointer"
                  >
                    + Follow
                  </button>
                )}
              </div>
            </div>

            {/* Context Line */}
            {connectionContext && (
              <div className="mt-1.5 text-[11px] text-[var(--mv-muted)] truncate">
                {connectionContext}
              </div>
            )}

            {/* Taste Match Strip (no inner box) */}
            <div className="mt-3">
              {isLockedPrivate ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--mv-muted)]">
                      <Lock className="h-3 w-3" />
                      <span>Private account</span>
                    </span>
                    <span className="truncate text-xs text-[var(--mv-muted)]">
                      Follow to unlock
                    </span>
                  </div>
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--mv-border)]" />
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--mv-text)] tabular-nums">
                      {person.tasteMatch !== null && person.tasteMatch !== undefined
                        ? `${person.tasteMatch}% match`
                        : "—% match"}
                    </span>
                    {Array.isArray(person.topGenres) && person.topGenres.length > 0 && (
                      <span className="truncate text-xs text-[var(--mv-muted)]">
                        {person.topGenres.slice(0, 2).join(" · ")}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--mv-accent)] to-[var(--mv-accent-deep)] transition-all duration-300"
                      style={{
                        width: `${
                          person.tasteMatch !== null && person.tasteMatch !== undefined
                            ? person.tasteMatch
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Bottom Row: Shared posters + Taste Fusion button */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
            {(() => {
              const sharedList =
                !isLockedPrivate && Array.isArray(person.sharedFavorites)
                  ? person.sharedFavorites
                  : [];
              const sharedCount =
                !isLockedPrivate
                  ? Number(person.sharedCount ?? sharedList.length ?? 0)
                  : 0;

              if (isLockedPrivate) {
                return (
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-8 w-6 rounded-md border border-dashed border-[var(--mv-border)]" />
                    <span className="text-[11px] font-medium text-[var(--mv-muted)] tabular-nums truncate">
                      Locked
                    </span>
                  </div>
                );
              }

              if (sharedCount > 0) {
                return (
                  <div className="flex items-center gap-2 min-w-0">
                    {sharedList.length > 0 && (
                      <div className="flex -space-x-1.5 overflow-hidden">
                        {sharedList.slice(0, 4).map((fav) => (
                          <img
                            key={fav.title}
                            src={sanitizeImageUrl(fav.poster) || FALLBACK_POSTER}
                            alt={fav.title}
                            title={fav.title}
                            className="inline-block h-8 w-6 rounded-md border border-[var(--mv-card)] object-cover shadow-xs transition-transform duration-200 hover:scale-110"
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_POSTER;
                            }}
                          />
                        ))}
                      </div>
                    )}
                    <span className="text-[11px] font-medium text-[var(--mv-muted)] tabular-nums truncate">
                      {sharedCount} shared
                    </span>
                  </div>
                );
              }

              return <div />;
            })()}

            {!isLockedPrivate && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenFusion) {
                    onOpenFusion(person.id);
                  } else if (onNavigate) {
                    onNavigate("Taste Fusion");
                  } else {
                    setActiveFusion(person);
                  }
                }}
                className="h-7 px-3 text-xs font-medium rounded-md inline-flex items-center gap-1.5 border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] shadow-xs transition-colors duration-150 hover:brightness-105 active:scale-95 shrink-0 cursor-pointer"
              >
                <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)]" />
                <span>Taste Fusion</span>
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6 w-full max-w-full pb-32 md:pb-12">
      {/* 1. Header & Controls */}
      <div className="space-y-0 md:space-y-4">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-3xl">
            Friends
          </h1>
        </div>

        {/* Compact Single-line Underline Tabs + Fusion Shortcut + Desktop Search */}
        <div className="flex items-center justify-between gap-2.5 pb-1">
          <div className="flex min-w-0 flex-1 items-center gap-5 sm:gap-6 overflow-x-auto no-scrollbar whitespace-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors duration-150 outline-none focus:outline-none shrink-0 cursor-pointer ${
                filterTab === "all"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>All</span>
              {filterTab === "all" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full pointer-events-none" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("following")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors duration-150 outline-none focus:outline-none shrink-0 cursor-pointer ${
                filterTab === "following"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>Following (<span className="tabular-nums">{directory.following.length}</span>)</span>
              {filterTab === "following" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full pointer-events-none" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("suggested")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors duration-150 outline-none focus:outline-none shrink-0 cursor-pointer ${
                filterTab === "suggested"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>Suggested (<span className="tabular-nums">{directory.suggested.length}</span>)</span>
              {filterTab === "suggested" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full pointer-events-none" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 pb-1">
            {followRequests.length > 0 && (
              <div ref={requestsRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowRequestsPopover((prev) => !prev)}
                  aria-expanded={showRequestsPopover}
                  aria-haspopup="true"
                  aria-label={`Follow requests (${followRequests.length})`}
                  className={`mv-glass h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11px] font-semibold shadow-2xs transition-all duration-150 active:scale-95 cursor-pointer ${
                    showRequestsPopover
                      ? "border-[var(--mv-accent)]/40 bg-[var(--mv-card)] text-[var(--mv-text)] ring-1 ring-[var(--mv-accent)]/25"
                      : "border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-text)] hover:border-[var(--mv-muted)]/40"
                  }`}
                >
                  <span>Requests</span>
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums">
                    {followRequests.length}
                  </span>
                </button>

                {showRequestsPopover && (
                  <div className="mv-glass absolute right-0 top-full mt-2 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/95 p-2 shadow-2xl backdrop-blur-2xl">
                    <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--mv-border)]/60">
                      <span className="font-space-mono text-[10px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                        Follow Requests
                      </span>
                      <span className="text-[10px] font-semibold text-[var(--mv-muted)] tabular-nums">
                        {followRequests.length}
                      </span>
                    </div>

                    <div className="mt-1 max-h-72 overflow-y-auto divide-y divide-[var(--mv-border)]/40">
                      {followRequests.map((req) => (
                        <div
                          key={req.id}
                          onClick={() => {
                            setShowRequestsPopover(false);
                            onViewFriend?.(req.id);
                          }}
                          className="flex items-center justify-between gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-[var(--mv-bg)]/60 cursor-pointer"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <img
                              src={sanitizeImageUrl(req.avatar) || FALLBACK_AVATAR}
                              alt={req.name}
                              className="h-8 w-8 shrink-0 rounded-full border border-[var(--mv-border)] object-cover"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-[var(--mv-text)]">
                                {req.name}
                              </div>
                              <div className="truncate text-[11px] text-[var(--mv-muted)]">
                                {req.handle?.startsWith("@") ? req.handle : `@${req.handle || ""}`}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAcceptRequest(req);
                              }}
                              className="h-6 rounded-md bg-[var(--mv-accent)] px-2 text-[11px] font-semibold text-[var(--mv-active-text)] hover:opacity-90 active:scale-95 transition-all cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeclineRequest(req);
                              }}
                              className="h-6 rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 text-[11px] font-medium text-[var(--mv-muted)] hover:border-rose-400 hover:text-rose-500 active:scale-95 transition-all cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (onOpenFusion) {
                  onOpenFusion(topFusionFriend?.id);
                } else if (onNavigate) {
                  onNavigate("Taste Fusion");
                } else if (topFusionFriend) {
                  setActiveFusion(topFusionFriend);
                }
              }}
              aria-label="Open Taste Fusion with top friend"
              title={topFusionFriend ? `Fusion with ${topFusionFriend.name}` : "Taste Fusion"}
              className="h-7 px-2.5 rounded-full inline-flex items-center gap-1 border border-[var(--mv-accent)]/35 bg-[var(--mv-accent-bg)] text-[11px] font-semibold text-[var(--mv-accent-deep)] shadow-2xs transition-all duration-150 hover:brightness-105 active:scale-95 cursor-pointer"
            >
              <Flame className="h-3 w-3 fill-[var(--mv-accent-deep)] shrink-0" />
              <span>Fusion</span>
            </button>

            {/* Desktop Search Bar (hidden on mobile since global header now handles @ search) */}
            <div className="hidden md:flex mv-glass min-h-9 w-60 items-center gap-2 rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)] px-3 py-1 shadow-xs shrink-0">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--mv-muted)]" />
            <input
              type="search"
              placeholder="Search friends..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border-0 bg-transparent text-xs text-[var(--mv-text)] outline-none placeholder:text-[var(--mv-muted)]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-colors duration-150 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. From Your Circle Strip */}
      {circleItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-[var(--mv-muted)]">
              From your circle
            </h2>
          </div>

          <div className="relative -mx-4 sm:-mx-6 lg:-mx-8">
            <FadeScrollRail
              className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory px-4 sm:px-6 lg:px-8 pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {circleItems.map((item) => (
                <article
                  key={`circle-${item.mediaKey || item.id || item.title}`}
                  onClick={() => openMediaDetail(item)}
                  className="group relative flex w-[120px] sm:w-[136px] shrink-0 cursor-pointer snap-start flex-col transition-all duration-200 hover:-translate-y-0.5"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-black/40 shadow-xs border border-[var(--mv-border)]/60 transition-colors duration-200 group-hover:border-[var(--mv-accent)]/60">
                    <img
                      src={sanitizeImageUrl(item.poster) || FALLBACK_CIRCLE_POSTER}
                      alt={item.title}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_CIRCLE_POSTER;
                      }}
                      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                    />
                  </div>

                  <div className="mt-2 flex flex-col">
                    <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
                      {item.title}
                    </h4>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--mv-muted)]">
                      <div className="flex items-center">
                        <div className="flex items-center -space-x-1.5">
                          {(item.friends || []).slice(0, 3).map((f) => (
                            <img
                              key={f.id || f.name}
                              src={sanitizeImageUrl(f.avatar) || FALLBACK_AVATAR}
                              alt={f.name}
                              title={f.name}
                              className="h-5 w-5 rounded-full object-cover ring-1 ring-[var(--mv-bg)] bg-black/20 shrink-0"
                            />
                          ))}
                        </div>
                        {(item.friends || []).length > 3 && (
                          <span className="ml-1.5 text-[10px] font-semibold text-[var(--mv-muted)] tabular-nums">
                            +{(item.friends || []).length - 3}
                          </span>
                        )}
                      </div>
                      {item.friendRating != null && (
                        <span className="font-medium text-amber-400 shrink-0 tabular-nums">
                          ★ {Number(item.friendRating).toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </FadeScrollRail>
          </div>
        </section>
      )}

      {/* 3. Sectioned Social Content */}
      {isLoading ? (
        <CinemaLoader context="friends" />
      ) : (
      <div className="space-y-8">
        {/* Section 1: Following */}
        {(filterTab === "all" || filterTab === "following") &&
          filteredFollowing.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold text-[var(--mv-muted)]">
                Following · <span className="tabular-nums">{filteredFollowing.length}</span>
              </h2>
              <div className="flex flex-col gap-3 md:grid md:grid-cols-2 lg:grid-cols-12 md:gap-4 w-full">
                {filteredFollowing.map((person) => renderPersonCard(person))}
              </div>
            </section>
          )}

        {/* Section 2: Mutuals & Suggested */}
        {(filterTab === "all" || filterTab === "suggested") &&
          filteredSuggested.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold text-[var(--mv-muted)]">
                Mutuals & suggested · <span className="tabular-nums">{filteredSuggested.length}</span>
              </h2>
              <div className="flex flex-col gap-3 md:grid md:grid-cols-2 lg:grid-cols-12 md:gap-4 w-full">
                {filteredSuggested.map((person) => renderPersonCard(person))}
              </div>
            </section>
          )}

        {/* Minimal Empty State if zero results match across both sections */}
        {filteredFollowing.length === 0 && filteredSuggested.length === 0 && (
          <div className="rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-12 text-center shadow-xs">
            <Search className="mx-auto h-8 w-8 text-[var(--mv-muted)]" />
            <h3 className="mt-3 text-sm font-bold text-[var(--mv-text)]">
              {search
                ? `No people found matching "${search}"`
                : "No people in this category"}
            </h3>
            <p className="mt-1 text-xs text-[var(--mv-muted)]">
              {search
                ? "Try searching for a different username, handle, or genre."
                : "Switch filter tabs to explore more community members and mutual connections."}
            </p>
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-4 h-7 px-3 text-xs font-medium rounded-md inline-flex items-center border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)] transition-colors duration-150 cursor-pointer"
              >
                Clear search
              </button>
            )}
          </div>
        )}
      </div>
      )}

      {/* 3. Taste Fusion Modal */}
      {activeFusion && (
        <TasteFusionModal
          friend={activeFusion}
          onClose={() => setActiveFusion(null)}
          onViewProfile={(id) => {
            setActiveFusion(null);
            onViewFriend?.(id);
          }}
        />
      )}
    </div>
  );
}
