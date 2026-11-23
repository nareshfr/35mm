import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Star,
  Flame,
  ArrowRight,
  Film,
  Bookmark,
  UserPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import {
  currentUser,
  friendsList,
} from "../data/mockData";
import TasteMatchBar from "../components/TasteMatchBar";
import Toast from "../components/Toast";
import Carousel from "../components/Carousel";
import { getTrendingMovies, getTrendingShows } from "../lib/trakt";
import { getSocialDirectory, subscribeSocial } from "../services/socialService";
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
import { openMediaDetail } from "../services/mediaDetails";
import GlobalTrendingModal from "../components/GlobalTrendingModal";

export default function Home({ onNavigate, onViewFriend, onOpenFusion, onOpenWrap }) {
  const [traktTrendingMovies, setTraktTrendingMovies] = useState([]);
  const [traktTrendingShows, setTraktTrendingShows] = useState([]);
  const [trendingTab, setTrendingTab] = useState("movies"); // 'movies' | 'shows'
  const [trackingItems, setTrackingItems] = useState([]);
  const [libraryItems, setLibraryItems] = useState([]);
  const [toast, setToast] = useState(null);
  const [showTrendingModal, setShowTrendingModal] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [socialDirectory, setSocialDirectory] = useState({ following: [], suggested: [], all: [] });
  const railRef = useRef(null);

  useEffect(() => {
    let active = true;
    async function loadSocial() {
      try {
        const dir = await getSocialDirectory();
        if (active && dir) {
          setSocialDirectory(dir);
        }
      } catch (err) {
        console.warn("Failed to load social directory:", err);
      }
    }
    loadSocial();
    const unsub = subscribeSocial(loadSocial);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const circleItems = useMemo(() => {
    const followed =
      socialDirectory.following && socialDirectory.following.length > 0
        ? socialDirectory.following
        : friendsList;

    const list = [];
    const seenTitles = new Set();

    followed.forEach((friend) => {
      const friendFirstName = friend.name ? friend.name.split(" ")[0] : "Friend";
      const friendAvatar = friend.avatar;

      const candidates = [
        ...(Array.isArray(friend.library) ? friend.library : []),
        ...(Array.isArray(friend.favorites) ? friend.favorites : []),
        ...(Array.isArray(friend.sharedFavorites) ? friend.sharedFavorites : []),
      ];

      candidates.forEach((media) => {
        const rating = Number(media.rating || 0);
        if (rating < 4.5) return;

        const key = (media.title || "").toLowerCase().trim();
        if (!key || seenTitles.has(key)) return;

        seenTitles.add(key);
        list.push({
          ...media,
          friendName: friendFirstName,
          friendAvatar,
          friendRating: rating,
        });
      });
    });

    list.sort((a, b) => b.friendRating - a.friendRating);
    return list.slice(0, 6);
  }, [socialDirectory.following]);

  const loadTrackingItems = useCallback(() => {
    getActiveTrackingItems().then((items) => {
      setTrackingItems(items);
    });
  }, []);

  const loadLibrary = useCallback(() => {
    getLibrary().then((items) => {
      if (Array.isArray(items)) {
        setLibraryItems(items);
      }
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

  const updateScrollButtons = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  }, []);

  const scrollRail = (direction) => {
    const el = railRef.current;
    if (!el) return;
    const distance = el.clientWidth;
    el.scrollBy({
      left: direction === "left" ? -distance : distance,
      behavior: "smooth",
    });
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

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    updateScrollButtons();
    el.addEventListener("scroll", updateScrollButtons, { passive: true });
    window.addEventListener("resize", updateScrollButtons);
    return () => {
      el.removeEventListener("scroll", updateScrollButtons);
      window.removeEventListener("resize", updateScrollButtons);
    };
  }, [updateScrollButtons, trendingTab, traktTrendingMovies, traktTrendingShows]);

  return (
    <div className="space-y-10 pt-2 sm:pt-0 pb-32 md:pb-12">
      {/* 1. Sleek 1-Row 2026 Wrap Bar & Swiss Flat Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--mv-border)]/60 pb-3">
        <button
          type="button"
          onClick={() => (onOpenWrap ? onOpenWrap() : onNavigate?.("Wrap"))}
          className="group inline-flex items-center gap-2.5 text-left cursor-pointer outline-none focus:outline-none"
        >
          <div className="h-7 w-7 rounded-lg bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
            <Film className="h-3.5 w-3.5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-bold text-[var(--mv-text)] group-hover:text-rose-500 transition-colors">
              2026 Wrap
            </span>
            <span className="text-xs text-[var(--mv-muted)]">
              · {currentUser.stats.total} logged
            </span>
          </div>
          <span className="text-xs font-semibold text-rose-500 group-hover:translate-x-0.5 transition-transform ml-1">
            View reel →
          </span>
        </button>

        {/* Flat borderless Swiss inline stat strip */}
        <div className="flex items-center gap-2 text-xs text-[var(--mv-muted)] overflow-x-auto no-scrollbar whitespace-nowrap pr-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => onNavigate?.("My Library")}
            className="hover:text-[var(--mv-text)] transition-colors cursor-pointer outline-none focus:outline-none shrink-0"
          >
            <strong className="font-bold tabular-nums text-[var(--mv-text)]">{currentUser.stats.movies}</strong> Movies
          </button>
          <span className="shrink-0">·</span>
          <button
            type="button"
            onClick={() => onNavigate?.("My Library")}
            className="hover:text-[var(--mv-text)] transition-colors cursor-pointer outline-none focus:outline-none shrink-0"
          >
            <strong className="font-bold tabular-nums text-[var(--mv-text)]">{currentUser.stats.shows}</strong> Shows
          </button>
          <span className="shrink-0">·</span>
          <button
            type="button"
            onClick={() => onNavigate?.("My Library")}
            className="hover:text-[var(--mv-text)] transition-colors cursor-pointer outline-none focus:outline-none shrink-0"
          >
            <strong className="font-bold tabular-nums text-[var(--mv-text)]">{currentUser.stats.books}</strong> Books
          </button>
          <span className="shrink-0">·</span>
          <button
            type="button"
            onClick={() => onNavigate?.("My Library")}
            className="hover:text-[var(--mv-text)] transition-colors cursor-pointer outline-none focus:outline-none shrink-0"
          >
            <strong className="font-bold tabular-nums text-[var(--mv-text)]">{currentUser.stats.manga}</strong> Manga
          </button>
        </div>
      </div>

      {/* 2. Main Two-Column Grid: Left Main Content + Right Social Rail */}
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:items-start">
        {/* Left 8 Cols */}
        <div className="space-y-10 md:col-span-8 min-w-0">
          {/* 1. Continue Watching & Reading */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold tracking-tight text-[var(--mv-text)] sm:text-xl">
                  Continue Watching & Reading
                </h3>
                <p className="text-xs text-[var(--mv-muted)]">
                  Pick up right where you left off across all media.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.("My Library")}
                className="flex items-center gap-1 text-xs font-semibold text-[var(--mv-accent-deep)] hover:underline"
              >
                <span>View all</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {trackingItems.length === 0 ? (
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
                  to search and add titles to your watchlist.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop (md:) 2-Column Grid */}
                <div className="hidden md:grid md:grid-cols-2 gap-4">
                  {trackingItems.map((item) => {
                    const genreDisplay =
                      Array.isArray(item.genres) && item.genres.length > 0
                        ? item.genres.join(" / ")
                        : item.genre || item.category;

                    const isMovie = item.category === "Movies";

                    return (
                      <div
                        key={item.id}
                        onClick={() => openMediaDetail(item)}
                        className="group relative flex cursor-pointer overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-3 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-[var(--mv-accent)]"
                      >
                        {/* Poster Thumbnail (No Video Player Overlay) */}
                        <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-black/40">
                          <img
                            src={item.poster}
                            alt={item.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            onError={(e) => {
                              e.target.src =
                                "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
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
                              <span className="text-[11px] font-medium text-[var(--mv-muted)]">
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
                            <div className="flex items-center justify-between pt-2">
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
                                className="flex items-center gap-1.5 rounded-lg border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-3 py-1 text-xs font-bold text-[var(--mv-accent-deep)] shadow-2xs transition-all hover:scale-105 hover:bg-[var(--mv-accent)] hover:text-white active:scale-95 cursor-pointer"
                                title="Mark movie as watched"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Mark Watched</span>
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-1.5 pt-2">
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
                                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs transition-all hover:scale-105 hover:bg-emerald-700 active:scale-95 cursor-pointer"
                                    title="Finished! Mark as completed"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>Mark as Complete</span>
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-[var(--mv-muted)]">
                                      {item.progressPct}%
                                    </span>
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickUpdate(item.id);
                                      }}
                                      className="rounded-md border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--mv-accent-deep)] shadow-2xs transition-all hover:scale-105 hover:bg-[var(--mv-accent)] hover:text-white active:scale-95 cursor-pointer"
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
                                      className="flex items-center gap-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 shadow-2xs transition-all hover:scale-105 hover:bg-emerald-600 hover:text-white active:scale-95 dark:text-emerald-400 cursor-pointer"
                                      title="Mark title as completed"
                                    >
                                      <Check className="h-3 w-3" />
                                      <span>Complete</span>
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    item.progressPct >= 100
                                      ? "bg-emerald-500"
                                      : "bg-[var(--mv-accent)]"
                                  }`}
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
                <div className="md:hidden w-full">
                  <Carousel
                    items={trackingItems.map((item) => {
                      const genreDisplay =
                        Array.isArray(item.genres) && item.genres.length > 0
                          ? item.genres.join(" / ")
                          : item.genre || item.category;

                      const isMovie = item.category === "Movies";

                      return (
                        <div
                          key={`carousel-${item.id}`}
                          onClick={() => openMediaDetail(item)}
                          className="group relative flex cursor-pointer overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-3.5 shadow-xs transition-all duration-200 w-full h-full select-none"
                        >
                          {/* Poster Thumbnail */}
                          <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-black/40">
                            <img
                              src={item.poster}
                              alt={item.title}
                              className="h-full w-full object-cover pointer-events-none"
                              onError={(e) => {
                                e.target.src =
                                  "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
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
                                <span className="text-[11px] font-medium text-[var(--mv-muted)]">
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
                              <div className="flex items-center justify-between pt-1.5 gap-2">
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
                                  className="flex items-center gap-1.5 rounded-lg border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-3 py-1.5 text-xs font-bold text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                  title="Mark movie as watched"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Mark Watched</span>
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1.5 pt-1.5">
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
                                      className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-xs transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                      title="Finished! Mark as completed"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      <span>Mark Complete</span>
                                    </button>
                                  ) : (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="font-bold text-[var(--mv-muted)]">
                                        {item.progressPct}%
                                      </span>
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleQuickUpdate(item.id);
                                        }}
                                        className="rounded-md border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-2.5 py-1 text-[10px] font-extrabold text-[var(--mv-accent-deep)] shadow-2xs transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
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
                                        className="flex items-center gap-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-600 shadow-2xs transition-all active:scale-95 dark:text-emerald-400 cursor-pointer whitespace-nowrap shrink-0"
                                        title="Mark title as completed"
                                      >
                                        <Check className="h-3 w-3" />
                                        <span>Complete</span>
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      item.progressPct >= 100
                                        ? "bg-emerald-500"
                                        : "bg-[var(--mv-accent)]"
                                    }`}
                                    style={{ width: `${Math.min(100, item.progressPct)}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    effect="scale"
                    peek={0}
                    gap={14}
                    frame={false}
                    indicator="dots"
                    arrows={false}
                    draggable={true}
                    theme={typeof window !== "undefined" && localStorage.getItem("mv-theme") === "light" ? "light" : "dark"}
                    baseWidth="100%"
                    aspectRatio={2.05}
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
                  <h3 className="text-lg font-bold tracking-tight text-[var(--mv-text)] sm:text-xl">
                    Global Trending Now
                  </h3>
                  <p className="text-xs text-[var(--mv-muted)]">
                    What the community is watching right now.
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 max-w-full">
                  {/* Movies / Shows Toggle */}
                  <div className="flex items-center shrink-0 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => handleTrendingTabChange("movies")}
                      className={`rounded-md px-2.5 py-1 transition-all ${
                        trendingTab === "movies"
                          ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                          : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                      }`}
                    >
                      Movies
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTrendingTabChange("shows")}
                      className={`rounded-md px-2.5 py-1 transition-all ${
                        trendingTab === "shows"
                          ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                          : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                      }`}
                    >
                      TV Shows
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Compact circular ‹ and › scroll buttons */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => scrollRail("left")}
                        disabled={!canScrollLeft}
                        aria-label="Scroll trending left"
                        className="grid h-7 w-7 place-items-center rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-text)] shadow-xs transition-all hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] disabled:pointer-events-none disabled:opacity-30"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollRail("right")}
                        disabled={!canScrollRight}
                        aria-label="Scroll trending right"
                        className="grid h-7 w-7 place-items-center rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-text)] shadow-xs transition-all hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] disabled:pointer-events-none disabled:opacity-30"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>

                    {/* View All button -> opens Global Trending Modal (no redirect to library!) */}
                    <button
                      type="button"
                      onClick={() => setShowTrendingModal(true)}
                      className="shrink-0 text-xs font-semibold text-[var(--mv-accent-deep)] hover:underline"
                    >
                      View All →
                    </button>
                  </div>
                </div>
              </div>

              {/* Horizontal Scrollable Rail with subtle edge gradients */}
              <div className="relative max-w-full">
                <div
                  ref={railRef}
                  className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-2 pr-4 sm:pr-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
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
                        className="group relative flex w-[calc((100%-0.75rem)/2)] shrink-0 cursor-pointer snap-start flex-col overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] transition-all duration-200 hover:-translate-y-1 hover:border-[var(--mv-accent)] hover:shadow-xl sm:w-[calc((100%-3*1rem)/4)] lg:w-[calc((100%-5*1rem)/6)]"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/40">
                          <img
                            src={item.poster}
                            alt={item.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            onError={(e) => {
                              e.currentTarget.src =
                                "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
                            }}
                          />

                          {/* Rating Badge */}
                          <div className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-amber-300 backdrop-blur-md">
                            <Star className="h-3 w-3 fill-amber-300" />
                            <span className="tabular-nums">{item.rating}</span>
                          </div>

                          {/* Watchers Badge */}
                          {item.watchers > 0 && (
                            <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full border border-white/20 bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                              <Flame className="h-3 w-3 text-[#ED1C24] fill-current" />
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
                                ? "border-emerald-500/50 bg-emerald-500/90 text-white"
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
                              {item.year} · {item.genres[0] || (trendingTab === "shows" ? "Series" : "Cinema")}
                            </p>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Subtle right-edge gradient fade hinting more scrollable content */}
                <div
                  className={`pointer-events-none absolute right-0 top-0 bottom-2 w-12 bg-gradient-to-l from-[var(--mv-bg)] to-transparent transition-opacity duration-300 ${
                    canScrollRight ? "opacity-100" : "opacity-0"
                  }`}
                />
                {/* Subtle left-edge gradient fade when scrolled */}
                <div
                  className={`pointer-events-none absolute left-0 top-0 bottom-2 w-12 bg-gradient-to-r from-[var(--mv-bg)] to-transparent transition-opacity duration-300 ${
                    canScrollLeft ? "opacity-100" : "opacity-0"
                  }`}
                />
              </div>
            </section>
          )}

          {/* 3. From Your Circle */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold tracking-tight text-[var(--mv-text)] sm:text-xl">
                  From Your Circle
                </h3>
                <p className="text-xs text-[var(--mv-muted)]">
                  Recent high-rated logs from friends you follow.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.("Friends")}
                className="shrink-0 text-xs font-semibold text-[var(--mv-accent-deep)] hover:underline"
              >
                Community →
              </button>
            </div>

            <div className="relative max-w-full">
              <div className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-2 pr-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:gap-4 sm:overflow-visible sm:pb-0 sm:pr-0">
                {circleItems.map((item) => (
                  <article
                    key={`circle-${item.id || item.title}`}
                    onClick={() => openMediaDetail(item)}
                    className="group relative flex w-[calc((100%-0.75rem)/2)] shrink-0 cursor-pointer snap-start flex-col sm:w-auto"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#181619] shadow-xs">
                      <img
                        src={item.poster}
                        alt={item.title}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.src =
                            "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                        }}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>

                    <div className="mt-2 flex flex-col">
                      <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                        {item.title}
                      </h4>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--mv-muted)]">
                        <img
                          src={item.friendAvatar}
                          alt={item.friendName}
                          className="h-3.5 w-3.5 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
                        />
                        <span className="truncate">{item.friendName}</span>
                        <span className="text-[var(--mv-muted)]/40">·</span>
                        <span className="font-medium text-amber-500">
                          {Number(item.friendRating).toFixed(1)}★
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Right 4 Cols: Social Activity & Friend Highlights */}
        <aside className="space-y-6 md:col-span-4 md:sticky md:top-[88px] md:self-start min-w-0">
          {/* Friends Activity Rail */}
          <div className="rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold tracking-tight text-[var(--mv-text)] sm:text-base">
                Friends Activity
              </h3>
              <button
                type="button"
                onClick={() => onNavigate?.("Friends")}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-2.5 py-1 text-xs font-semibold text-[var(--mv-text)] shadow-2xs transition-all hover:border-[var(--mv-accent)]/50 hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] active:scale-95"
              >
                <UserPlus className="h-3 w-3 text-[var(--mv-accent-deep)]" />
                <span>+ Find</span>
              </button>
            </div>

            <div className="mt-3 divide-y divide-[var(--mv-border)]">
              {friendsList.map((friend) => (
                <div
                  key={friend.id}
                  onClick={() => onViewFriend?.(friend.id)}
                  className="group -mx-1.5 flex cursor-pointer items-center gap-3 rounded-xl px-1.5 py-2.5 transition-colors hover:bg-[var(--mv-accent-bg)]/30"
                >
                  <img
                    src={friend.avatar}
                    alt={friend.name}
                    className="h-8.5 w-8.5 shrink-0 rounded-full border border-[var(--mv-border)] object-cover shadow-2xs"
                  />
                  <div className="min-w-0 flex-1">
                    {/* Line 1: Name + Compact Match Pill */}
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="truncate text-xs font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] group-hover:underline">
                        {friend.name}
                      </h4>
                      <span className="shrink-0 rounded-full border border-[var(--mv-accent)]/20 bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-extrabold tracking-tight text-[var(--mv-accent-deep)]">
                        {friend.tasteMatch}%
                      </span>
                    </div>

                    {/* Line 2: Activity + Timestamp */}
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[var(--mv-muted)]">
                      <span className="truncate">{friend.recentActivity}</span>
                      <span className="shrink-0 text-[10px] opacity-75">
                        {friend.activityTime?.replace(" hours ago", "h ago").replace(" hour ago", "h ago") || "2h ago"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Taste Fusion CTA Card */}
          <div className="relative overflow-hidden rounded-3xl border border-[var(--mv-border)] bg-gradient-to-br from-[var(--mv-card)] via-[var(--mv-card)] to-[var(--mv-accent-bg)] p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--mv-accent-deep)]">
              <Flame className="h-4 w-4" />
              <span>Taste Fusion</span>
            </div>
            <h4 className="mt-2 text-sm font-bold text-[var(--mv-text)] sm:text-base">
              Compare your taste with Elena Rostova
            </h4>
            <p className="mt-1 text-xs text-[var(--mv-muted)]">
              Elena is <strong>{friendsList[0].archetype}</strong>. You both share 94% compatibility in Science Fiction and Thrillers.
            </p>

            {/* Dedicated Taste Match Bar Capsule */}
            <div className="mt-3">
              <TasteMatchBar score={94} size="md" showLabel={false} />
            </div>

            {/* Overlapping Shared Posters */}
            <div className="mt-4 flex -space-x-3">
              {friendsList[0].sharedFavorites.map((fav) => (
                <img
                  key={fav.title}
                  src={fav.poster}
                  alt={fav.title}
                  title={fav.title}
                  onError={(e) => {
                    e.currentTarget.src =
                      "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
                  }}
                  className="h-14 w-10 rounded-lg border-2 border-[var(--mv-card)] bg-stone-800 object-cover shadow-md"
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => (onOpenFusion ? onOpenFusion("f1") : onNavigate?.("Taste Fusion"))}
              className="mt-4 w-full rounded-xl bg-[var(--mv-accent)] py-2.5 text-center text-xs font-bold text-[var(--mv-active-text)] shadow-md transition-all hover:scale-[1.02] active:scale-95"
            >
              Open Taste Fusion
            </button>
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
