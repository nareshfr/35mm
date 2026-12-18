import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Star,
  Flame,
  ArrowRight,
  Bookmark,
  UserPlus,
  Check,
  CheckCircle2,
  ChevronRight,
  Plus,
  X,
} from "lucide-react";
import {
  currentUser,
  friendsList,
} from "../data/mockData";
import TasteMatchBar from "../components/TasteMatchBar";
import Toast from "../components/Toast";
import Carousel from "../components/Carousel";
import SegmentedTabs from "../components/SegmentedTabs";
import { getTrendingMovies, getTrendingShows } from "../lib/trakt";
import {
  getSocialDirectory,
  subscribeSocial,
  buildCircleItemsFromUsers,
} from "../services/socialService";
import {
  getActiveTrackingItems,
  markItemComplete,
  restoreItemStatus,
  updateItemProgress,
  subscribeLibrary,
  getLibrary,
  addWatchlistItems,
  removeLibraryItem,
} from "../services/libraryStore";
import { isRealSupabaseUser } from "../services/authService";
import {
  getFriendLibraryItems,
  getTasteMatchViewerId,
  resolveFriendMatch,
  subscribeTasteMatchUpdates,
} from "../services/tasteMatchService";
import { openMediaDetail } from "../services/mediaDetails";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import GlobalTrendingModal from "../components/GlobalTrendingModal";
import FadeScrollRail from "../components/FadeScrollRail";
import { getWrapDate } from "../utils/completionDate";
import CinemaLoader from "../components/CinemaLoader";

const FALLBACK_POSTER =
  "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
const FALLBACK_CIRCLE_POSTER =
  "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";

function formatRelativeActivityTime(iso, nowMs) {
  if (!iso) return "recent";
  const diffMs = Math.max(0, nowMs - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

export default function Home({ onNavigate, onViewFriend, onOpenFusion, onOpenWrap }) {
  const [traktTrendingMovies, setTraktTrendingMovies] = useState([]);
  const [traktTrendingShows, setTraktTrendingShows] = useState([]);
  const [trendingTab, setTrendingTab] = useState("movies"); // 'movies' | 'shows'
  const [trackingItems, setTrackingItems] = useState(null);
  const [libraryItems, setLibraryItems] = useState([]);
  const [hasLoadedLibrary, setHasLoadedLibrary] = useState(false);
  const [toast, setToast] = useState(null);
  const [showTrendingModal, setShowTrendingModal] = useState(false);
  const [socialReady, setSocialReady] = useState(false);
  const [socialDirectory, setSocialDirectory] = useState({ following: [], suggested: [], all: [] });
  const [activityNowMs, setActivityNowMs] = useState(() => Date.now());
  const [matchRevision, setMatchRevision] = useState(0);
  const railRef = useRef(null);

  useEffect(() => {
    return subscribeTasteMatchUpdates(() => {
      setMatchRevision((r) => r + 1);
    });
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSocial() {
      try {
        const dir = await getSocialDirectory();
        if (active && dir) {
          setSocialDirectory(dir);
          setActivityNowMs(Date.now());
        }
      } catch (err) {
        console.warn("Failed to load social directory:", err);
      } finally {
        if (active) setSocialReady(true);
      }
    }
    loadSocial();
    const unsub = subscribeSocial(loadSocial);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const isSignedIn = isRealSupabaseUser();

  const circleItems = useMemo(() => {
    const followed = isSignedIn
      ? socialDirectory.following || []
      : socialDirectory.following && socialDirectory.following.length > 0
      ? socialDirectory.following
      : friendsList;

    return buildCircleItemsFromUsers(followed, { limit: 6 });
  }, [isSignedIn, socialDirectory.following]);

  const viewerId = getTasteMatchViewerId();

  const resolveHomeFriendMatch = useCallback(
    (friendObj) => {
      void matchRevision;
      if (!friendObj) return { score: null, topGenres: [] };
      if (!hasLoadedLibrary) {
        return {
          score: friendObj.tasteMatch ?? null,
          topGenres: Array.isArray(friendObj.topGenres) ? friendObj.topGenres : [],
        };
      }
      const theirLib = getFriendLibraryItems(friendObj);
      const resolved = resolveFriendMatch({
        currentUserId: viewerId,
        otherUserId: friendObj.id,
        myLib: libraryItems,
        theirLib,
      });
      return {
        score: resolved.score,
        topGenres:
          Array.isArray(friendObj.topGenres) && friendObj.topGenres.length > 0
            ? friendObj.topGenres
            : resolved.topGenres,
      };
    },
    [hasLoadedLibrary, libraryItems, viewerId, matchRevision]
  );

  const friendsActivityFeed = useMemo(() => {
    if (!isSignedIn) {
      const guestPool =
        socialDirectory.following && socialDirectory.following.length > 0
          ? socialDirectory.following
          : friendsList;
      return guestPool.slice(0, 5).map((friend) => ({
        id: friend.id,
        friendId: friend.id,
        name: friend.name,
        avatar: friend.avatar,
        tasteMatch: resolveHomeFriendMatch(friend).score,
        actionText: friend.recentActivity,
        timeLabel:
          friend.activityTime
            ?.replace(" hours ago", "h ago")
            .replace(" hour ago", "h ago") || "2h ago",
      }));
    }

    const events = [];
    (socialDirectory.following || []).forEach((friend) => {
      const lib = Array.isArray(friend.library) ? friend.library : [];
      const syncedScore = resolveHomeFriendMatch(friend).score;
      lib.forEach((item) => {
        if (!item?.title) return;
        const rating =
          item.rating !== null && item.rating !== undefined
            ? Number(item.rating)
            : 0;
        let actionText = `Logged ${item.title}`;
        if (rating > 0) {
          actionText = `Rated ${rating.toFixed(1)}★ ${item.title}`;
        } else if (item.status === "Completed") {
          actionText = `Completed ${item.title}`;
        } else if (item.status === "Currently Watching") {
          actionText = `Watching ${item.title}`;
        }

        events.push({
          id: `${friend.id}-${item.mediaKey || item.id || item.title}`,
          friendId: friend.id,
          name: friend.name,
          avatar: friend.avatar,
          tasteMatch: syncedScore,
          actionText,
          updatedAt: item.updatedAt || null,
          timeLabel: formatRelativeActivityTime(item.updatedAt, activityNowMs),
        });
      });
    });

    events.sort((a, b) => {
      const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return tB - tA;
    });

    const MAX_ITEMS = 5;
    const MAX_PER_USER = 2;
    const counts = new Map();
    const pickedIds = new Set();
    const selected = [];

    // Pass 1: 1 most recent log per unique user
    for (const ev of events) {
      if (selected.length >= MAX_ITEMS) break;
      const uid = ev.friendId || ev.name;
      if (counts.has(uid)) continue;
      counts.set(uid, 1);
      pickedIds.add(ev.id);
      selected.push(ev);
    }

    // Pass 2: fill remaining slots up to MAX_ITEMS, capping each user at MAX_PER_USER
    for (const ev of events) {
      if (selected.length >= MAX_ITEMS) break;
      if (pickedIds.has(ev.id)) continue;
      const uid = ev.friendId || ev.name;
      const count = counts.get(uid) || 0;
      if (count >= MAX_PER_USER) continue;
      counts.set(uid, count + 1);
      pickedIds.add(ev.id);
      selected.push(ev);
    }

    selected.sort((a, b) => {
      const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return tB - tA;
    });

    return selected;
  }, [isSignedIn, socialDirectory.following, activityNowMs, resolveHomeFriendMatch]);

  const topFusionFriend = useMemo(() => {
    if (!isSignedIn) {
      const guestPool =
        socialDirectory.following && socialDirectory.following.length > 0
          ? socialDirectory.following
          : friendsList;
      const ranked = [...guestPool]
        .map((f) => ({ friend: f, ...resolveHomeFriendMatch(f) }))
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
      const best = ranked[0];
      if (!best?.friend) return null;
      const f = best.friend;
      const genresList = (best.topGenres || []).slice(0, 2);
      return {
        id: f.id,
        name: f.name,
        archetype: f.archetype || "",
        tasteMatch: best.score,
        genresLabel: best.score !== null ? genresList.join(" & ") : "",
        posters: f.sharedFavorites || [],
      };
    }

    const following = [...(socialDirectory.following || [])]
      .map((f) => ({ friend: f, ...resolveHomeFriendMatch(f) }))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const topEntry = following[0];
    if (!topEntry?.friend) return null;
    const best = topEntry.friend;

    const myKeys = new Set(
      libraryItems.map((m) => String(m.title || "").toLowerCase().trim()).filter(Boolean)
    );
    const friendLib = Array.isArray(best.library) ? best.library : [];
    const friendFavs = Array.isArray(best.favorites) ? best.favorites : [];
    const overlap = friendLib.filter((m) =>
      myKeys.has(String(m.title || "").toLowerCase().trim())
    );
    const posters = (
      overlap.length > 0 ? overlap : friendFavs.length > 0 ? friendFavs : friendLib
    )
      .filter((m) => Boolean(sanitizeImageUrl(m?.poster)))
      .slice(0, 4);

    const genresList = (topEntry.topGenres || []).slice(0, 2);

    return {
      id: best.id,
      name: best.name,
      archetype: best.archetype || "",
      tasteMatch: topEntry.score,
      genresLabel: topEntry.score !== null ? genresList.join(" & ") : "",
      posters,
    };
  }, [isSignedIn, socialDirectory.following, libraryItems, resolveHomeFriendMatch]);

  const loadTrackingItems = useCallback(() => {
    getActiveTrackingItems().then((items) => {
      setTrackingItems(items);
    });
  }, []);

  const visibleTrackingItems = useMemo(
    () => trackingItems?.slice(0, 4) || [],
    [trackingItems]
  );

  const loadLibrary = useCallback(() => {
    getLibrary()
      .then((items) => {
        if (Array.isArray(items)) {
          setLibraryItems(items);
        }
      })
      .finally(() => {
        setHasLoadedLibrary(true);
      });
  }, []);

  useEffect(() => {
    loadTrackingItems();
    loadLibrary();
    const unsubscribe = subscribeLibrary(() => {
      loadTrackingItems();
      loadLibrary();
    });
    return unsubscribe;
  }, [loadTrackingItems, loadLibrary]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const isInLibrary = useCallback(
    (candidate) => {
      if (!candidate || !libraryItems.length) return false;
      const title = (candidate.title || "").trim().toLowerCase();
      const cat = candidate.category || (candidate.mediaType === "show" ? "Shows" : "Movies");
      return libraryItems.some((lib) => {
        if (candidate.id && lib.id === candidate.id) return true;
        if (candidate.traktId && lib.traktId && lib.traktId === candidate.traktId) return true;
        if (candidate.slug && lib.slug && lib.slug === candidate.slug) return true;
        return lib.title?.trim().toLowerCase() === title && lib.category === cat;
      });
    },
    [libraryItems]
  );

  const handleQuickAdd = async (item) => {
    const category = trendingTab === "shows" ? "Shows" : "Movies";
    const itemWithCategory = { ...item, category };
    const inLib = isInLibrary(itemWithCategory);

    if (inLib) {
      await removeLibraryItem(itemWithCategory);
      setToast({
        title: `Removed "${item.title}" from Watchlist`,
        subtitle: "Updated library state",
      });
    } else {
      await addWatchlistItems([itemWithCategory]);
      setToast({
        title: `Added "${item.title}" to Watchlist`,
        subtitle: "Saved to your planned queue",
      });
    }
  };

  const handleTrendingTabChange = (tab) => {
    setTrendingTab(tab);
    if (railRef.current) {
      railRef.current.scrollTo({ left: 0, behavior: "smooth" });
    }
  };

  const handleQuickUpdate = async (id) => {
    const updated = await updateItemProgress(id);
    if (!updated) return;
    if (updated.status === "Completed") {
      setTrackingItems((prev) => prev.filter((item) => item.id !== id));
      setToast({
        title: `Marked "${updated.title || "Title"}" as complete`,
        subtitle: "Saved to your completed library",
      });
      return;
    }
    setTrackingItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updated } : item))
    );
  };

  const handleComplete = async (item) => {
    const res = await markItemComplete(item.id);
    if (!res) return;

    setTrackingItems((prev) => prev.filter((it) => it.id !== item.id));

    setToast({
      title: `Marked "${item.title}" as complete`,
      subtitle: "Saved to your completed library",
      actionLabel: "Undo",
      item,
      previousStatus: res.previous?.status || item.status,
      previousProgress: { progress: item.progress, progressPct: item.progressPct },
    });
  };

  const handleUndo = async () => {
    if (!toast?.item) return;
    const { item, previousStatus, previousProgress } = toast;
    await restoreItemStatus(item.id, previousStatus, previousProgress);
    setToast(null);
    loadTrackingItems();
  };

  const getQuickUpdateLabel = (item) => {
    if (item.category === "Shows") return "+1 Ep";
    if (item.category === "Books") return "+10p";
    if (item.category === "Manga") return "+1 Ch";
    return "+1";
  };

  useEffect(() => {
    let active = true;
    getTrendingMovies(20).then((movies) => {
      if (active && movies && movies.length > 0) {
        setTraktTrendingMovies(movies);
      }
    });
    getTrendingShows(20).then((shows) => {
      if (active && shows && shows.length > 0) {
        setTraktTrendingShows(shows);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const [today] = useState(() => new Date());
  const wrapYear = today.getFullYear();
  const bannerKey = `35mm_wrap_dismissed_${wrapYear}`;
  const openYearlyWrap = () => onOpenWrap?.(null, "yearly");

  const [isWrapDismissed, setIsWrapDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(bannerKey) === "true";
    } catch {
      return false;
    }
  });

  const handleDismissWrap = (e) => {
    e.stopPropagation();
    setIsWrapDismissed(true);
    try {
      localStorage.setItem(bannerKey, "true");
    } catch {
      // ignore
    }
  };

  const heroStats = useMemo(() => {
    const counts = { Movies: 0, Shows: 0, Books: 0, Manga: 0 };
    for (const item of libraryItems) {
      if (getWrapDate(item)?.year === wrapYear && Object.hasOwn(counts, item.category)) {
        counts[item.category]++;
      }
    }
    return counts;
  }, [libraryItems, wrapYear]);

  return (
    <div className="space-y-4 md:space-y-10 pt-1 md:pt-0 pb-32 md:pb-12">
      {/* December Wrap banner */}
      {today.getMonth() === 11 && !isWrapDismissed && (
        <div className="relative w-full pt-0 pb-0 md:pt-1 md:pb-2">
          {/* Subtle × Dismiss button in top-right */}
          <button
            type="button"
            onClick={handleDismissWrap}
            aria-label={`Dismiss ${wrapYear} Wrap`}
            title="Dismiss Wrap"
            className="absolute top-0 right-0 p-1 text-[var(--mv-muted)] opacity-40 hover:opacity-100 transition-opacity duration-150 cursor-pointer outline-none z-20"
          >
            <X className="h-3.5 w-3.5" />
          </button>

          <div
            role="button"
            tabIndex={0}
            onClick={openYearlyWrap}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openYearlyWrap();
              }
            }}
            className="group grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 md:flex md:items-center md:justify-between md:gap-6 cursor-pointer focus:outline-none"
          >
            {/* Typography Collision: current year (Obviously Wide font) overlapped by calligraphic Wrap (Pinyon Script) */}
            <div className="flex items-baseline shrink-0">
              <span
                className="font-black italic tracking-tight leading-none text-5xl sm:text-7xl text-[var(--mv-text)] select-none"
                style={{
                  fontFamily: '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif',
                  fontWeight: 900,
                  fontStyle: "italic",
                  textShadow: "0 0 24px rgba(225,29,72,0.18)",
                }}
              >
                {wrapYear}
              </span>
              <span
                className="font-['Pinyon_Script'] italic text-3xl sm:text-5xl text-[#e11d48] -ml-3 sm:-ml-5 -mt-1 sm:-mt-2 inline-block drop-shadow-sm select-none"
                style={{ fontFamily: "'Pinyon Script', cursive" }}
              >
                Wrap
              </span>
            </div>

            {/* Watch Reel Pill Button with diagonal light sheen sweep animation (No arrow, text-only) */}
            <div className="shrink-0 flex items-center pr-7 md:pr-8 md:order-3">
              <span className="relative overflow-hidden inline-flex items-center justify-center bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-semibold px-3.5 py-1.5 md:px-4 md:py-2 rounded-full shadow-xs active:scale-95 transition-all duration-200 hover:shadow-[0_0_16px_rgba(225,29,72,0.35)] before:absolute before:inset-0 before:-translate-x-full hover:before:translate-x-full before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500">
                <span>Open yearly Wrap</span>
              </span>
            </div>

            {/* Tiny mono film-credit metadata */}
            <div className="col-span-2 md:order-2 md:flex-1 min-w-0 font-mono tabular-nums text-[10px] sm:text-[11px] tracking-wider text-[var(--mv-muted)]">
              {!hasLoadedLibrary ? (
                <span className="inline-block h-3 w-48 rounded bg-black/[0.08] dark:bg-white/[0.1] animate-pulse align-middle" />
              ) : (
                `${heroStats.Movies} MOVIES · ${heroStats.Shows} SHOWS · ${heroStats.Books} BOOKS · ${heroStats.Manga} MANGA`
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Main Two-Column Grid: Left Main Content + Right Social Rail */}
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:items-start">
        {/* Left 8 Cols */}
        <div className="space-y-10 md:col-span-8 min-w-0">
          {/* 1. Continue Watching & Reading */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-xl">
                  Continue Watching & Reading
                </h3>
                <p className="text-xs text-[var(--mv-muted)]">
                  Pick up right where you left off across all media
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.("My Library")}
                className="group inline-flex items-center gap-1 text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-accent-deep)] transition-colors cursor-pointer"
              >
                <span>View all</span>
                <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </div>

            {trackingItems === null ? (
              <CinemaLoader context="home" fullPage={false} className="min-h-[128px] py-4" />
            ) : visibleTrackingItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] bg-[var(--mv-card)]/50 p-8 text-center">
                <Bookmark className="h-8 w-8 text-[var(--mv-muted)] opacity-60" />
                <h4 className="mt-2 text-sm font-bold text-[var(--mv-text)]">
                  No active tracking items
                </h4>
                <p className="mt-1 max-w-sm text-xs text-[var(--mv-muted)]">
                  Your queue is clear. Press{" "}
                  <kbd className="rounded border border-[var(--mv-border)] bg-[var(--mv-bg)] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    /
                  </kbd>{" "}
                  to search and add titles to your watchlist
                </p>
              </div>
            ) : (
              <>
                {/* Desktop (md:) 2-Column Grid */}
                <div className="hidden md:grid md:grid-cols-2 gap-4">
                  {visibleTrackingItems.map((item) => {
                    const genreDisplay =
                      Array.isArray(item.genres) && item.genres.length > 0
                        ? item.genres.join(" / ")
                        : item.genre || item.category;

                    const isMovie = item.category === "Movies";

                    return (
                      <div
                        key={item.id}
                        onClick={() => openMediaDetail(item)}
                        className="group relative flex cursor-pointer overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-3 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--mv-accent)]/60 h-32"
                      >
                        {/* Poster Thumbnail (No Video Player Overlay) */}
                        <div className="relative h-full w-20 shrink-0 overflow-hidden rounded-xl bg-black/40">
                          <img
                            src={sanitizeImageUrl(item.poster) || FALLBACK_POSTER}
                            alt={item.title}
                            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                            onError={(e) => {
                              e.target.src = FALLBACK_POSTER;
                            }}
                          />
                        </div>

                        {/* Meta & Controls */}
                        <div className="ml-3.5 flex flex-1 min-w-0 flex-col justify-between py-0.5">
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="rounded-md bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mv-accent-deep)]">
                                {item.category}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--mv-muted)] tabular-nums">
                                {item.year}
                              </span>
                            </div>
                            <h4 className="mt-1 line-clamp-1 text-sm font-bold text-[var(--mv-text)]">
                              {item.title}
                            </h4>
                            <p className="line-clamp-1 text-xs text-[var(--mv-muted)]">
                              {genreDisplay}
                            </p>
                          </div>

                          {/* Media-Specific Controls */}
                          {isMovie ? (
                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[11px] font-medium text-[var(--mv-muted)]">
                                {item.status === "Planned" ? "Watchlist · Up Next" : "Up Next"}
                              </span>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleComplete(item);
                                }}
                                className="flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer"
                                title="Mark movie as watched"
                              >
                                <Check className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                                <span>Watched</span>
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-1.5 pt-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[var(--mv-text)]">
                                  {item.progress}
                                </span>

                                {item.progressPct >= 100 ? (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleComplete(item);
                                    }}
                                    className="flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer"
                                    title="Finished! Mark as completed"
                                  >
                                    <CheckCircle2 className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                                    <span>Complete</span>
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-[var(--mv-muted)] text-[10px] tabular-nums">
                                      {item.progressPct}%
                                    </span>
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickUpdate(item.id);
                                      }}
                                      className="flex items-center justify-center h-6 px-2 rounded-md border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)] text-[11px] font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                      title={`Increment: ${getQuickUpdateLabel(item)}`}
                                    >
                                      <span>{getQuickUpdateLabel(item)}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleComplete(item);
                                      }}
                                      className="flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                      title="Mark title as completed"
                                    >
                                      <Check className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                                      <span>Complete</span>
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                                <div
                                  className="h-full rounded-full transition-all duration-300 bg-[var(--mv-accent)]"
                                  style={{ width: `${Math.min(100, item.progressPct)}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mobile (< md) Swipeable React Bits Carousel */}
                <div className="md:hidden -mx-4 overflow-hidden">
                  <Carousel
                    items={visibleTrackingItems.map((item) => {
                      const genreDisplay =
                        Array.isArray(item.genres) && item.genres.length > 0
                          ? item.genres.join(" / ")
                          : item.genre || item.category;

                      const isMovie = item.category === "Movies";

                      return (
                        <div
                          key={`carousel-${item.id}`}
                          onClick={() => openMediaDetail(item)}
                          className="group relative flex cursor-pointer overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-3 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--mv-accent)]/60 w-full h-32 select-none"
                        >
                          {/* Poster Thumbnail */}
                          <div className="relative h-full w-20 shrink-0 overflow-hidden rounded-xl bg-black/40">
                            <img
                              src={sanitizeImageUrl(item.poster) || FALLBACK_POSTER}
                              alt={item.title}
                              className="h-full w-full object-cover pointer-events-none transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                              onError={(e) => {
                                e.target.src = FALLBACK_POSTER;
                              }}
                            />
                          </div>

                          {/* Meta & Controls */}
                          <div className="ml-3 flex flex-1 min-w-0 flex-col justify-between py-0.5">
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="rounded-md bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mv-accent-deep)]">
                                  {item.category}
                                </span>
                                <span className="text-[11px] font-medium text-[var(--mv-muted)] tabular-nums">
                                  {item.year}
                                </span>
                              </div>
                              <h4 className="mt-1 line-clamp-1 text-sm font-bold text-[var(--mv-text)]">
                                {item.title}
                              </h4>
                              <p className="line-clamp-1 text-xs text-[var(--mv-muted)]">
                                {genreDisplay}
                              </p>
                            </div>

                            {/* Media-Specific Controls */}
                            {isMovie ? (
                              <div className="flex items-center justify-between pt-1 gap-2">
                                <span className="text-[11px] font-medium text-[var(--mv-muted)] truncate">
                                  {item.status === "Planned" ? "Watchlist · Up Next" : "Up Next"}
                                </span>
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleComplete(item);
                                  }}
                                  className="flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                  title="Mark movie as watched"
                                >
                                  <Check className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                                  <span>Watched</span>
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1.5 pt-1">
                                <div className="flex items-center justify-between text-[11px] gap-2">
                                  <span className="font-semibold text-[var(--mv-text)] truncate">
                                    {item.progress}
                                  </span>

                                  {item.progressPct >= 100 ? (
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleComplete(item);
                                      }}
                                      className="flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                      title="Finished! Mark as completed"
                                    >
                                      <CheckCircle2 className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                                      <span>Complete</span>
                                    </button>
                                  ) : (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="font-bold text-[var(--mv-muted)] text-[10px] tabular-nums">
                                        {item.progressPct}%
                                      </span>
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleQuickUpdate(item.id);
                                        }}
                                        className="flex items-center justify-center h-6 px-2 rounded-md border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)] text-[11px] font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                        title={`Increment: ${getQuickUpdateLabel(item)}`}
                                      >
                                        <span>{getQuickUpdateLabel(item)}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleComplete(item);
                                        }}
                                        className="flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/80 text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                        title="Mark title as completed"
                                      >
                                        <Check className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                                        <span>Complete</span>
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                                  <div
                                    className="h-full rounded-full transition-all duration-300 bg-[var(--mv-accent)]"
                                    style={{ width: `${Math.min(100, item.progressPct)}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    effect="none"
                    peek={16}
                    gap={12}
                    frame={false}
                    indicator="dots"
                    arrows={false}
                    draggable={true}
                    theme={typeof window !== "undefined" && localStorage.getItem("mv-theme") === "dark" ? "dark" : "light"}
                    baseWidth="100%"
                    aspectRatio={null}
                  />
                </div>
              </>
            )}
          </section>

          {/* 2. Global Trending Now */}
          {(traktTrendingMovies.length > 0 || traktTrendingShows.length > 0) && (
            <section className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-lg font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-xl">
                    Global Trending Now
                  </h3>
                  <p className="text-xs text-[var(--mv-muted)]">
                    What the community is watching right now
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 max-w-full">
                  {/* Movies / Shows Toggle with spring sliding pill */}
                  <SegmentedTabs
                    options={[
                      { id: "movies", label: "Movies" },
                      { id: "shows", label: "TV Shows" },
                    ]}
                    value={trendingTab}
                    onChange={handleTrendingTabChange}
                    size="sm"
                  />

                  {/* View All button -> opens Global Trending Modal (no redirect to library!) */}
                  <button
                    type="button"
                    onClick={() => setShowTrendingModal(true)}
                    className="group inline-flex items-center gap-1 text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-accent-deep)] transition-colors shrink-0 cursor-pointer"
                  >
                    <span>View all</span>
                    <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>

              {/* Horizontal Scrollable Rail with dynamic edge fades */}
              <div className="relative max-w-full">
                <FadeScrollRail
                  onRailNode={(node) => {
                    railRef.current = node;
                  }}
                  className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-2 pr-8 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                >
                  {(trendingTab === "movies" ? traktTrendingMovies : traktTrendingShows).map((item, index) => {
                    const itemWithCategory = {
                      ...item,
                      category: trendingTab === "shows" ? "Shows" : "Movies",
                    };
                    const inLib = isInLibrary(itemWithCategory);

                    return (
                      <article
                        key={item.id || item.slug || index}
                        onClick={() => openMediaDetail(itemWithCategory)}
                        className="group relative flex w-[calc((100%-0.75rem)/2)] shrink-0 cursor-pointer snap-start flex-col overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--mv-accent)]/60 sm:w-[calc((100%-3*1rem)/4)] lg:w-[calc((100%-5*1rem)/6)]"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/40">
                          <img
                            src={sanitizeImageUrl(item.poster) || FALLBACK_POSTER}
                            alt={item.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_POSTER;
                            }}
                          />

                          {/* Rating Badge */}
                          <div className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-amber-400 backdrop-blur-md">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            <span className="tabular-nums">{item.rating}</span>
                          </div>

                          {/* Watchers Badge */}
                          {item.watchers > 0 && (
                            <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full border border-white/20 bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                              <Flame className="h-3 w-3 text-[var(--accent-crimson)] fill-current" />
                              <span className="tabular-nums">{item.watchers}</span>
                            </div>
                          )}

                          {/* Quick Add + / ✓ Button on Poster Hover */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleQuickAdd(item);
                            }}
                            title={inLib ? "In Watchlist / Library" : "Add to Watchlist"}
                            aria-label={inLib ? "In Watchlist / Library" : "Add to Watchlist"}
                            className={`absolute bottom-2.5 right-2.5 grid h-7 w-7 place-items-center rounded-full border shadow-md backdrop-blur-md transition-all active:scale-95 ${
                              inLib
                                ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
                                : "border-white/30 bg-black/70 text-white hover:border-[var(--mv-accent)] hover:bg-[var(--mv-accent)]"
                            }`}
                          >
                            {inLib ? (
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            ) : (
                              <Plus className="h-4 w-4 stroke-[2.5]" />
                            )}
                          </button>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-3">
                          <div>
                            <h4 className="line-clamp-1 text-xs font-bold text-[var(--mv-text)] sm:text-sm">
                              {item.title}
                            </h4>
                            <p className="mt-1 line-clamp-1 text-[11px] text-[var(--mv-muted)]">
                              <span className="tabular-nums">{item.year}</span> · {item.genres[0] || (trendingTab === "shows" ? "Series" : "Cinema")}
                            </p>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </FadeScrollRail>
              </div>
            </section>
          )}

          {/* 3. From Your Circle */}
          {socialReady && circleItems.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-xl">
                  From Your Circle
                </h3>
                <p className="text-xs text-[var(--mv-muted)]">
                  Recent high-rated logs from friends you follow
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.("Friends")}
                className="group inline-flex items-center gap-1 text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-accent-deep)] transition-colors shrink-0 cursor-pointer"
              >
                <span>View circle</span>
                <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </div>

            <div className="relative -mx-4 sm:mx-0">
              <FadeScrollRail className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory px-4 sm:px-0 pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:gap-4 sm:overflow-visible sm:pb-0">
                {circleItems.map((item) => (
                  <article
                    key={`circle-${item.id || item.title}`}
                    onClick={() => openMediaDetail(item)}
                    className="group relative flex w-[calc((100%-0.75rem)/2)] shrink-0 cursor-pointer snap-start flex-col sm:w-auto transition-all duration-200 hover:-translate-y-0.5"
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
                      <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                        {item.title}
                      </h4>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--mv-muted)]">
                        <div className="flex items-center">
                          <div className="flex items-center -space-x-1.5">
                            {(item.friends || []).slice(0, 3).map((f) => (
                              <img
                                key={f.id || f.name}
                                src={sanitizeImageUrl(f.avatar) || currentUser.avatar}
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
        </div>

        {/* Right 4 Cols: Social Activity & Friend Highlights */}
        <aside className="space-y-6 md:col-span-4 md:sticky md:top-[88px] md:self-start min-w-0">
          {/* Friends Activity Rail */}
          <div className="rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-base">
                Friends Activity
              </h3>
              <button
                type="button"
                onClick={() => onNavigate?.("Friends")}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-2.5 py-1 text-xs font-medium text-[var(--mv-text)] shadow-2xs transition-colors hover:border-[var(--mv-accent)]/50 hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] active:scale-95 cursor-pointer"
              >
                <UserPlus className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                <span>Find friends</span>
              </button>
            </div>

            <div className="mt-3 space-y-1">
              {!socialReady || !hasLoadedLibrary ? <CinemaLoader context="friends" fullPage={false} /> : friendsActivityFeed.length > 0 ? (
                friendsActivityFeed.map((activity) => (
                  <div
                    key={activity.id}
                    onClick={() => onViewFriend?.(activity.friendId)}
                    className="group -mx-1.5 flex cursor-pointer items-center gap-3 rounded-xl px-1.5 py-2.5 transition-colors hover:bg-[var(--mv-accent-bg)]/30"
                  >
                    <img
                      src={sanitizeImageUrl(activity.avatar) || currentUser.avatar}
                      alt={activity.name}
                      className="h-8 w-8 shrink-0 rounded-full border border-[var(--mv-border)] object-cover shadow-2xs"
                    />
                    <div className="min-w-0 flex-1">
                      {/* Line 1: Name + Compact Match Pill */}
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-xs font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                          {activity.name}
                        </h4>
                        {activity.tasteMatch !== null && activity.tasteMatch !== undefined && (
                          <span className="shrink-0 rounded-full border border-[var(--mv-accent)]/20 bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--mv-accent-deep)]">
                            {activity.tasteMatch}%
                          </span>
                        )}
                      </div>

                      {/* Line 2: Activity + Timestamp */}
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[var(--mv-muted)]">
                        <span className="truncate">{activity.actionText}</span>
                        <span className="shrink-0 text-[10px] opacity-75 tabular-nums">
                          {activity.timeLabel}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-5 text-center space-y-2.5">
                  <p className="text-xs text-[var(--mv-muted)]">
                    Follow friends to see their activity
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate?.("Friends")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1 text-[11px] font-medium text-[var(--mv-text)] hover:border-[var(--mv-accent)]/50 hover:text-[var(--mv-accent-deep)] transition-colors cursor-pointer"
                  >
                    <UserPlus className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                    <span>Find friends</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Taste Fusion CTA Card */}
          <div className="relative overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 shadow-xs transition-all duration-200 hover:border-[var(--mv-accent)]/50">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mv-accent-deep)]">
              <Flame className="h-4 w-4 fill-current" />
              <span>Taste Fusion</span>
            </div>
            {!socialReady || !hasLoadedLibrary ? <CinemaLoader context="fusion" fullPage={false} /> : topFusionFriend ? (
              <>
                <h4 className="mt-2 text-sm font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-base">
                  Compare taste with {topFusionFriend.name}
                </h4>
                <p className="mt-1 text-xs text-[var(--mv-muted)] leading-relaxed">
                  {topFusionFriend.tasteMatch !== null && topFusionFriend.tasteMatch !== undefined ? (
                    <>
                      You both share{" "}
                      <span className="tabular-nums font-semibold text-[var(--mv-text)]">
                        {topFusionFriend.tasteMatch}%
                      </span>{" "}
                      compatibility
                      {topFusionFriend.genresLabel
                        ? ` in ${topFusionFriend.genresLabel}`
                        : ""}
                    </>
                  ) : (
                    "Log titles in your archive to unlock live Taste Fusion compatibility."
                  )}
                </p>

                {/* Dedicated Taste Match Bar Capsule */}
                <div className="mt-3">
                  <TasteMatchBar
                    score={topFusionFriend.tasteMatch}
                    size="md"
                    showLabel={false}
                  />
                </div>

                {/* Overlapping Shared Posters */}
                {topFusionFriend.posters.length > 0 && (
                  <div className="mt-4 flex -space-x-3">
                    {topFusionFriend.posters.map((fav) => (
                      <img
                        key={fav.id || fav.title}
                        src={sanitizeImageUrl(fav.poster) || FALLBACK_POSTER}
                        alt={fav.title}
                        title={fav.title}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_POSTER;
                        }}
                        className="h-14 w-10 rounded-lg border-2 border-[var(--mv-card)] bg-black/40 object-cover shadow-xs transition-transform duration-200 hover:scale-105"
                      />
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onOpenFusion
                      ? onOpenFusion(topFusionFriend.id)
                      : onNavigate?.("Taste Fusion")
                  }
                  className="mt-4 w-full h-8 rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 text-xs font-medium shadow-2xs transition-all active:scale-95 cursor-pointer hover:opacity-90 flex items-center justify-center gap-1.5"
                >
                  <span>Compare taste</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <h4 className="mt-2 text-sm font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-base">
                  Compare taste DNA
                </h4>
                <p className="mt-1 text-xs text-[var(--mv-muted)] leading-relaxed">
                  Follow a friend to compare taste DNA
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate?.("Friends")}
                  className="mt-4 w-full h-8 rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 text-xs font-medium shadow-2xs transition-all active:scale-95 cursor-pointer hover:opacity-90 flex items-center justify-center gap-1.5"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Find friends</span>
                </button>
              </>
            )}
          </div>
        </aside>
      </div>

      <Toast
        toast={toast}
        onDismiss={() => setToast(null)}
        onAction={handleUndo}
      />

      {/* Global Trending Explorer Modal */}
      <GlobalTrendingModal
        isOpen={showTrendingModal}
        initialTab={trendingTab}
        movies={traktTrendingMovies}
        shows={traktTrendingShows}
        onClose={() => setShowTrendingModal(false)}
        onOpenDetail={openMediaDetail}
        onQuickAdd={handleQuickAdd}
        isInLibrary={isInLibrary}
      />
    </div>
  );
}
