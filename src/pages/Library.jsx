import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import Navbar from "../components/Navbar";
import SegmentedTabs from "../components/SegmentedTabs";
import {
  Star,
  Heart,
  Check,
  Film,
  LayoutGrid,
  Maximize2,
  Minimize2,
  ChevronRight,
  Search,
  Plus,
} from "lucide-react";
import {
  getLibrary,
  subscribeLibrary,
  addWatchedItems,
  addWatchlistItems,
  hydrateLibraryPosters,
  markItemComplete,
  toggleFavoriteItem,
  getShowProgress,
} from "../services/libraryStore";
import { searchMedia } from "../services/mediaSearch";
import { openMediaDetail } from "../services/mediaDetails";
import { isInvalidPoster, resolveMediaPoster } from "../services/posterHydration";
import { formatCompletedDate, getTodayDateString } from "../utils/completionDate";
import { allMedia } from "../data/mockData";
import FlexCarousel from "../components/FlexCarousel";

const STARTER_ESSENTIALS = [
  allMedia.find((m) => m.title === "Interstellar"),
  allMedia.find((m) => m.title === "Parasite"),
  allMedia.find((m) => m.title === "The Dark Knight"),
  allMedia.find((m) => m.title === "Dune: Part Two"),
  allMedia.find((m) => m.title === "Breaking Bad"),
  allMedia.find((m) => m.title === "Severance"),
  {
    id: "s-aot",
    traktId: 1429,
    tmdbId: 1429,
    slug: "attack-on-titan-2013",
    title: "Attack on Titan",
    category: "Shows",
    year: 2013,
    genres: ["Animation", "Action", "Dark Fantasy"],
    poster: "https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg",
    description: "Humanity fights for survival behind giant walls against colossal humanoid Titans.",
  },
  allMedia.find((m) => m.title === "Project Hail Mary"),
  {
    id: "b-dune",
    title: "Dune",
    category: "Books",
    year: 1965,
    genres: ["Sci-Fi", "Adventure"],
    poster: "https://covers.openlibrary.org/b/id/10591731-L.jpg",
    description: "Paul Atreides navigates desert politics and prophecy on the planet Arrakis.",
  },
  allMedia.find((m) => m.title === "The Three-Body Problem"),
  allMedia.find((m) => m.title === "Berserk"),
  allMedia.find((m) => m.title === "Monster"),
  allMedia.find((m) => m.title === "Vinland Saga"),
].filter(Boolean);

function focusGlobalSearchBar() {
  if (typeof document === "undefined") return;
  const input = document.querySelector(".mv-search-input");
  if (input) {
    input.focus();
    input.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function StarterEmptyState({ category, totalLibraryCount, onQuickLog }) {
  const [hydratedPosters, setHydratedPosters] = useState({});
  const [busyKey, setBusyKey] = useState(null);

  const suggestions = useMemo(() => {
    if (category === "All") {
      // Balanced mix across Movies, Shows, Books, Manga (8 essentials)
      const picks = [
        "Interstellar",
        "Parasite",
        "Breaking Bad",
        "Severance",
        "Attack on Titan",
        "Project Hail Mary",
        "Berserk",
        "Monster",
      ];
      return picks
        .map((t) => STARTER_ESSENTIALS.find((m) => m.title === t))
        .filter(Boolean);
    }
    return STARTER_ESSENTIALS.filter((m) => m.category === category).slice(0, 6);
  }, [category]);

  useEffect(() => {
    let active = true;
    suggestions.forEach((item) => {
      if (isInvalidPoster(item.poster)) {
        resolveMediaPoster(item).then((res) => {
          if (active && res?.poster) {
            setHydratedPosters((prev) => ({ ...prev, [item.title]: res.poster }));
          }
        });
      }
    });
    return () => {
      active = false;
    };
  }, [suggestions]);

  const handleAction = async (e, item, mode) => {
    e.stopPropagation();
    const key = `${item.title}-${mode}`;
    setBusyKey(key);
    try {
      const enriched = {
        ...item,
        poster: hydratedPosters[item.title] || item.poster,
      };
      if (mode === "done") {
        await addWatchedItems([
          {
            ...enriched,
            status: "Completed",
            completedAt: getTodayDateString(),
            completedPrecision: "day",
          },
        ]);
      } else {
        await addWatchlistItems([enriched]);
      }
      onQuickLog?.();
    } finally {
      setBusyKey(null);
    }
  };

  const isBrandNew = totalLibraryCount === 0;

  return (
    <div className="space-y-8 py-4 sm:py-6">
      {/* Clean Editorial Empty Header (Unboxed) */}
      <div className="flex flex-col items-start justify-between gap-4 pb-2 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            {isBrandNew ? "Start your 35mm archive" : `No ${category} archived yet`}
          </h2>
          <p className="max-w-lg text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {isBrandNew
              ? "Mark your first title as Completed, In Progress, or Planned — or quick-add from essentials below."
              : `Search for ${category.toLowerCase()} above or 1-tap add an essential below to start your ${category.toLowerCase()} shelf.`}
          </p>
        </div>

        <button
          type="button"
          onClick={focusGlobalSearchBar}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[var(--mv-accent)] px-4 py-2 text-xs font-semibold text-[var(--mv-active-text)] shadow-xs transition-all hover:opacity-90 active:scale-95 cursor-pointer"
        >
          <Search className="h-3.5 w-3.5" />
          <span>{isBrandNew ? "Search a title" : `Search ${category}`}</span>
        </button>
      </div>

      {/* Curated 1-Tap Starter Shelf */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#e11d48]">
            QUICK START · ESSENTIALS
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Tap a poster for rating & notes
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {suggestions.map((item) => {
            const posterSrc = hydratedPosters[item.title] || item.poster;
            const isBusyDone = busyKey === `${item.title}-done`;
            const isBusyPlan = busyKey === `${item.title}-plan`;

            return (
              <article
                key={item.id || item.title}
                onClick={() => openMediaDetail({ ...item, poster: posterSrc })}
                className="group flex flex-col cursor-pointer"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-black/8 dark:border-white/10 bg-zinc-900/10 dark:bg-white/5 shadow-xs transition-all duration-200 group-hover:border-[#e11d48]/50">
                  {posterSrc ? (
                    <img
                      src={posterSrc}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      {item.title}
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <h4
                    className="line-clamp-1 text-xs font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-[#e11d48] transition-colors"
                    title={item.title}
                  >
                    {item.title}
                  </h4>
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {item.year} · {item.category}
                  </p>
                </div>

                {/* Compact Dual 1-Tap Quick-Log Controls */}
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    disabled={isBusyDone || isBusyPlan}
                    onClick={(e) => handleAction(e, item, "done")}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.06] px-2 py-1 text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 hover:border-[#e11d48]/50 hover:bg-[#e11d48]/10 hover:text-[#e11d48] transition-colors active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    <span>Done</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusyDone || isBusyPlan}
                    onClick={(e) => handleAction(e, item, "plan")}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.06] px-2 py-1 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:border-black/25 dark:hover:border-white/25 hover:text-zinc-900 dark:hover:text-white transition-colors active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Plan</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const FORMATS = ["All", "Movies", "Shows", "Books", "Manga"];

const classicStatuses = [
  { id: "All Status", label: "All status" },
  { id: "Completed", label: "Completed" },
  { id: "In Progress", label: "In progress" },
  { id: "Planned", label: "Planned" },
];

/**
 * Clean borderless horizontal underline tab bar with sliding 2px pink underline
 */
function FormatUnderlineTabs({ active, onChange, options = FORMATS }) {
  const containerRef = useRef(null);
  const itemRefs = useRef({});
  const [indicator, setIndicator] = useState(null);

  const update = useCallback(() => {
    const container = containerRef.current;
    const activeEl = itemRefs.current[active];
    if (!container || !activeEl) {
      setIndicator(null);
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    setIndicator({
      left: activeRect.left - containerRect.left + container.scrollLeft,
      width: activeRect.width,
    });
  }, [active]);

  useLayoutEffect(() => {
    update();
  }, [update, options]);

  useEffect(() => {
    const handleResize = () => update();
    window.addEventListener("resize", handleResize);
    const container = containerRef.current;
    if (container) {
      container.addEventListener("scroll", handleResize, { passive: true });
    }
    return () => {
      window.removeEventListener("resize", handleResize);
      if (container) {
        container.removeEventListener("scroll", handleResize);
      }
    };
  }, [update]);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center gap-6 overflow-x-auto no-scrollbar whitespace-nowrap scroll-smooth py-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map((opt) => {
        const isActive = opt === active;
        return (
          <button
            key={opt}
            ref={(el) => {
              itemRefs.current[opt] = el;
            }}
            type="button"
            onClick={() => onChange(opt)}
            className={`relative pb-2.5 text-sm sm:text-base font-bold tracking-tight transition-colors cursor-pointer select-none ${
              isActive
                ? "text-[var(--mv-text)]"
                : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
            }`}
          >
            {opt}
          </button>
        );
      })}

      {indicator && (
        <span
          className="absolute bottom-0 h-[2px] bg-[var(--accent-crimson,#f43f5e)] rounded-full transition-all duration-300 ease-out pointer-events-none"
          style={{
            transform: `translateX(${indicator.left}px)`,
            width: `${indicator.width}px`,
          }}
        />
      )}
    </div>
  );
}

/**
 * Frameless 2:3 poster card for shelves and grid
 */
function FramelessPosterCard({
  media,
  type = "standard", // 'inProgress' | 'planned' | 'completed' | 'trakt'
  isFavorite = false,
  onToggleFavorite,
  onOpenDetail,
  onMarkComplete,
  inLibrary = false,
  onAdd,
}) {
  const isPlanned = type === "planned" || media.status === "Planned";
  const isInProgress =
    type === "inProgress" ||
    media.status === "Currently Watching" ||
    media.status === "Currently Reading";

  const showProgress = useMemo(
    () => (media.category === "Shows" ? getShowProgress(media) : null),
    [media]
  );

  const progressPct =
    media.category === "Shows" && showProgress
      ? showProgress.progressPct
      : media.progressPct ??
        (media.totalEpisodes && media.currentEpisode
          ? Math.round((media.currentEpisode / media.totalEpisodes) * 100)
          : media.totalPages && media.currentPage
          ? Math.round((media.currentPage / media.totalPages) * 100)
          : 0);

  const progressText = useMemo(() => {
    if (media.category === "Shows" && showProgress) {
      return `S${showProgress.activeSeason} · ${showProgress.watchedInSeason}/${showProgress.totalInSeason} eps`;
    }
    if (media.category === "Books" || media.category === "Manga") {
      if (media.currentPage) return `p. ${media.currentPage}`;
      if (progressPct) return `${progressPct}%`;
      return "Reading";
    }
    if (progressPct) return `${progressPct}%`;
    return "Watching";
  }, [media, progressPct, showProgress]);

  return (
    <article
      onClick={onOpenDetail}
      className="group relative flex flex-col cursor-pointer transition-all duration-200 select-none"
    >
      {/* Poster Image Container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-black/40 shadow-xs">
        <img
          src={
            media.poster && !isInvalidPoster(media.poster)
              ? media.poster
              : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E"
          }
          alt={media.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          onError={(e) => {
            e.target.src =
              "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E";
          }}
        />

        {/* Rating Badge Top-Left */}
        {media.rating && (
          <div className="absolute left-2 top-2 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-md">
            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
            <span className="tabular-nums">{media.rating}</span>
          </div>
        )}

        {/* Planned Shelf: Mark Complete Checkmark Icon */}
        {isPlanned && onMarkComplete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMarkComplete();
            }}
            aria-label="Mark as complete"
            title="Mark as complete"
            className="absolute right-8 top-2 grid h-6 w-6 place-items-center rounded-full border border-white/20 bg-black/50 text-white hover:text-emerald-400 hover:border-emerald-400/50 hover:bg-black/75 backdrop-blur-md transition-all duration-150 active:scale-90 cursor-pointer"
          >
            <Check className="h-3 w-3" />
          </button>
        )}

        {/* Favorite Heart Top-Right */}
        {onToggleFavorite && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            aria-label={isFavorite ? "Remove favorite" : "Mark as favorite"}
            title={isFavorite ? "Favorite" : "Mark as favorite"}
            className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md transition-colors duration-150 hover:bg-black/75 cursor-pointer"
          >
            <Heart
              className={`h-3 w-3 transition-colors duration-150 ${
                isFavorite
                  ? "fill-[var(--accent-crimson,#f43f5e)] text-[var(--accent-crimson,#f43f5e)]"
                  : "text-white"
              }`}
            />
          </button>
        )}

        {/* Shelf 1 — In Progress: Segmented season bar for Shows, continuous bar for Books/Manga */}
        {isInProgress && media.category === "Shows" && showProgress ? (
          <div className="absolute inset-x-0 bottom-0 flex h-1.5 gap-[2px] bg-black/55 px-[1px] py-[1px]">
            {showProgress.seasons.map((s) => {
              const segFillPct = s.isCompleted
                ? 100
                : s.totalCount > 0
                ? Math.min(100, Math.round((s.watchedCount / s.totalCount) * 100))
                : 0;
              return (
                <div
                  key={`seg-s${s.seasonNumber}`}
                  className="h-full flex-1 overflow-hidden rounded-full bg-white/25"
                  title={`Season ${s.seasonNumber}: ${s.watchedCount}/${s.totalCount} eps`}
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent-crimson,#f43f5e)] transition-all duration-300"
                    style={{ width: `${segFillPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          isInProgress && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50 overflow-hidden">
              <div
                className="h-full bg-[var(--accent-crimson,#f43f5e)] transition-all duration-300"
                style={{ width: `${Math.min(100, progressPct || 25)}%` }}
              />
            </div>
          )
        )}
      </div>

      {/* Meta Content Underneath Poster */}
      <div className="pt-2">
        <h4
          className="line-clamp-1 text-xs font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150"
          title={media.title}
        >
          {media.title}
        </h4>

        <div className="mt-0.5 flex items-center justify-between text-[11px] text-[var(--mv-muted)]">
          {isInProgress ? (
            <>
              <span>{media.category}</span>
              <span className="font-semibold text-[var(--accent-crimson,#f43f5e)] tabular-nums">
                {progressText}
              </span>
            </>
          ) : isPlanned ? (
            <>
              <span className="tabular-nums truncate">
                {media.category === "Shows" && showProgress
                  ? `S${showProgress.activeSeason} · ${showProgress.watchedInSeason}/${showProgress.totalInSeason}`
                  : `${media.year ? `${media.year} · ` : ""}${media.category}`}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkComplete?.();
                }}
                className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 transition-colors shrink-0"
              >
                Complete
              </button>
            </>
          ) : type === "trakt" ? (
            <>
              <span className="tabular-nums">
                {media.year ? `${media.year} · ` : ""}
                {media.category}
              </span>
              {onAdd && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!inLibrary) onAdd();
                  }}
                  disabled={inLibrary}
                  className={`text-[10px] font-semibold transition-colors ${
                    inLibrary
                      ? "text-[var(--mv-muted)] cursor-default"
                      : "text-[var(--accent-crimson,#f43f5e)] hover:underline cursor-pointer"
                  }`}
                >
                  {inLibrary ? "In library" : "+ Add"}
                </button>
              )}
            </>
          ) : (
            <>
              <span className="tabular-nums truncate">
                {media.category === "Shows" && showProgress ? (
                  <>
                    {media.status === "Completed" && media.completedAt
                      ? `${formatCompletedDate(media.completedAt, media.completedPrecision || "day")} · `
                      : ""}
                    {showProgress.totalSeasons}{" "}
                    {showProgress.totalSeasons === 1 ? "Season" : "Seasons"}
                  </>
                ) : (
                  <>
                    {media.status === "Completed" && media.completedAt
                      ? `${formatCompletedDate(media.completedAt, media.completedPrecision || "day")} · `
                      : media.year
                      ? `${media.year} · `
                      : ""}
                    {media.category}
                  </>
                )}
              </span>
              {media.rating && (
                <span className="tabular-nums text-amber-400 font-medium shrink-0">★ {media.rating}</span>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export default function Library({ searchQuery = "" }) {
  const [libraryItems, setLibraryItems] = useState([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [completedViewMode, setCompletedViewMode] = useState("reel");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [traktResults, setTraktResults] = useState([]);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );

  // Layout mode: 'shelves' (default) | 'classic'
  const [layoutMode, setLayoutMode] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("35mm_library_layout") || "shelves";
    }
    return "shelves";
  });

  useEffect(() => {
    const handleLayoutChange = () => {
      setLayoutMode(localStorage.getItem("35mm_library_layout") || "shelves");
    };
    window.addEventListener("35mm_layout_change", handleLayoutChange);
    window.addEventListener("storage", handleLayoutChange);
    return () => {
      window.removeEventListener("35mm_layout_change", handleLayoutChange);
      window.removeEventListener("storage", handleLayoutChange);
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!isFullscreen) return undefined;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (document.querySelector("[data-media-detail-drawer]")) {
          return;
        }
        setIsFullscreen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullscreen]);

  useEffect(() => {
    let active = true;

    const loadLibrary = () => {
      getLibrary()
        .then((items) => {
          if (active && Array.isArray(items)) {
            setLibraryItems(items);
          }
        })
        .finally(() => {
          if (active) setIsLoadingLibrary(false);
        });
    };

    loadLibrary();
    hydrateLibraryPosters();
    const unsubscribe = subscribeLibrary(loadLibrary);

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const effectiveSearchQuery = searchQuery.startsWith("/") ? "" : searchQuery;

  useEffect(() => {
    const query = effectiveSearchQuery.trim();
    if (query.length < 2) return;

    let active = true;
    const timer = setTimeout(() => {
      searchMedia(query).then((results) => {
        if (active && Array.isArray(results)) {
          setTraktResults(results);
        }
      });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [effectiveSearchQuery]);

  const activeTraktResults =
    effectiveSearchQuery.trim().length >= 2 ? traktResults : [];

  const libraryKeys = useMemo(() => {
    const keys = new Set();
    libraryItems.forEach((m) => {
      if (m.id) keys.add(String(m.id));
      if (m.traktId) keys.add(String(m.traktId));
      if (m.title) keys.add(m.title.toLowerCase().trim());
    });
    return keys;
  }, [libraryItems]);

  const toggleFavorite = async (id) => {
    await toggleFavoriteItem(id);
  };

  // Filtered by Category + Search (used for Grouped Shelves)
  const itemsForFormat = useMemo(() => {
    return libraryItems.filter((media) => {
      const matchesCategory =
        category === "All" ||
        (category === "Movies" && media.category === "Movies") ||
        (category === "Shows" && media.category === "Shows") ||
        (category === "Books" && media.category === "Books") ||
        (category === "Manga" && media.category === "Manga");

      const matchesSearch =
        !effectiveSearchQuery ||
        media.title.toLowerCase().includes(effectiveSearchQuery.trim().toLowerCase());

      return matchesCategory && matchesSearch;
    });
  }, [libraryItems, category, effectiveSearchQuery]);

  // Grouped Shelves partition
  const inProgressItems = useMemo(() => {
    return itemsForFormat.filter(
      (m) =>
        m.status === "Currently Watching" ||
        m.status === "Currently Reading" ||
        m.status === "In Progress"
    );
  }, [itemsForFormat]);

  const plannedItems = useMemo(() => {
    return itemsForFormat.filter(
      (m) => m.status === "Planned" || m.status === "Watchlist"
    );
  }, [itemsForFormat]);

  const completedItems = useMemo(() => {
    return itemsForFormat.filter((m) => m.status === "Completed");
  }, [itemsForFormat]);

  // Classic mode filtering (includes statusFilter)
  const classicFilteredMedia = useMemo(() => {
    return libraryItems.filter((media) => {
      const matchesCategory =
        category === "All" ||
        (category === "Movies" && media.category === "Movies") ||
        (category === "Shows" && media.category === "Shows") ||
        (category === "Books" && media.category === "Books") ||
        (category === "Manga" && media.category === "Manga");

      const matchesStatus =
        statusFilter === "All Status" ||
        (statusFilter === "Completed" && media.status === "Completed") ||
        (statusFilter === "In Progress" &&
          (media.status === "Currently Watching" || media.status === "Currently Reading")) ||
        (statusFilter === "Planned" && media.status === "Planned");

      const matchesSearch = media.title
        .toLowerCase()
        .includes(effectiveSearchQuery.trim().toLowerCase());

      return matchesCategory && matchesStatus && matchesSearch;
    });
  }, [libraryItems, category, statusFilter, effectiveSearchQuery]);

  // Carousel items for Completed reel
  const completedCarouselItems = useMemo(() => {
    const sourceList = layoutMode === "shelves" ? completedItems : classicFilteredMedia;
    return sourceList.map((item) => {
      const dateStr =
        item.status === "Completed" && item.completedAt
          ? formatCompletedDate(item.completedAt, item.completedPrecision || "day")
          : item.year || "";
      return {
        src: isInvalidPoster(item.poster) ? "" : item.poster,
        alt: item.title,
        title: item.title,
        subtitle: `${dateStr} · ${item.category || item.type || ""}${
          item.rating ? ` · ★ ${item.rating}` : ""
        }`,
        media: item,
      };
    });
  }, [layoutMode, completedItems, classicFilteredMedia]);

  return (
    <section className="space-y-6 pb-32 md:pb-12">
      {/* ============================================================== */}
      {/* 1. TOP FORMAT BAR                                              */}
      {/* ============================================================== */}
      {layoutMode === "shelves" ? (
        /* Single quiet borderless underline tab bar + right count (Zero status pills) */
        <div className="flex items-center justify-between pb-1.5 pt-0.5">
          <FormatUnderlineTabs active={category} onChange={setCategory} />

          <span className="text-xs text-[var(--mv-muted)] tabular-nums shrink-0 ml-4 select-none">
            <span className="tabular-nums font-semibold tracking-[-0.04em] text-[var(--mv-text)]">
              {itemsForFormat.length}
            </span>{" "}
            {itemsForFormat.length === 1 ? "title" : "titles"}
          </span>
        </div>
      ) : (
        /* Classic mode: Category pills + Status filter pills */
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-nowrap max-w-full py-0.5">
            <Navbar active={category} onChange={setCategory} />
          </div>

          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap scroll-smooth py-1 pr-4 max-w-full [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {classicStatuses.map((status) => (
              <button
                key={status.id}
                type="button"
                onClick={() => setStatusFilter(status.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                  statusFilter === status.id
                    ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                    : "border border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:border-[var(--mv-accent)]/50"
                }`}
              >
                {status.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. MAIN CONTENT                                                */}
      {/* ============================================================== */}
      {isLoadingLibrary ? (
        <div className="space-y-8 animate-pulse py-2">
          <div className="h-5 w-36 rounded-md bg-black/[0.06] dark:bg-white/[0.08]" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="space-y-2">
                <div className="aspect-[2/3] w-full rounded-xl bg-black/[0.05] dark:bg-white/[0.06]" />
                <div className="h-3 w-3/4 rounded bg-black/[0.05] dark:bg-white/[0.06]" />
                <div className="h-2.5 w-1/2 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
              </div>
            ))}
          </div>
        </div>
      ) : layoutMode === "shelves" ? (
        /* ------------------------------------------------------------ */
        /* GROUPED SHELVES LAYOUT                                       */
        /* ------------------------------------------------------------ */
        <div className="space-y-10">
          {/* Shelves 1 & 2 — In Progress + Planned (side by side on browser/desktop) */}
          {(inProgressItems.length > 0 || plannedItems.length > 0) && (
            <div
              className={
                inProgressItems.length > 0 && plannedItems.length > 0
                  ? "grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10 items-start"
                  : ""
              }
            >
              {/* Shelf 1 — In Progress */}
              {inProgressItems.length > 0 && (
                <section className="space-y-3 min-w-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base sm:text-lg font-bold tracking-tight text-[var(--mv-text)]">
                        In Progress
                      </h3>
                      <span className="text-xs text-[var(--mv-muted)] tabular-nums">
                        ({inProgressItems.length})
                      </span>
                    </div>
                  </div>

                  {/* Horizontal Scrollable Poster Rail */}
                  <div className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x pb-2 pr-4 sm:pr-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {inProgressItems.map((media) => (
                      <div key={media.id} className="w-[136px] sm:w-[156px] shrink-0 snap-start">
                        <FramelessPosterCard
                          media={media}
                          type="inProgress"
                          isFavorite={Boolean(media.favorite)}
                          onToggleFavorite={() => toggleFavorite(media.id)}
                          onOpenDetail={() => openMediaDetail(media)}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Shelf 2 — Planned */}
              {plannedItems.length > 0 && (
                <section className="space-y-3 min-w-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base sm:text-lg font-bold tracking-tight text-[var(--mv-text)]">
                        Planned
                      </h3>
                      <span className="text-xs text-[var(--mv-muted)] tabular-nums">
                        ({plannedItems.length})
                      </span>
                    </div>
                  </div>

                  {/* Horizontal Scrollable Poster Rail */}
                  <div className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x pb-2 pr-4 sm:pr-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {plannedItems.map((media) => (
                      <div key={media.id} className="w-[136px] sm:w-[156px] shrink-0 snap-start">
                        <FramelessPosterCard
                          media={media}
                          type="planned"
                          isFavorite={Boolean(media.favorite)}
                          onToggleFavorite={() => toggleFavorite(media.id)}
                          onOpenDetail={() => openMediaDetail(media)}
                          onMarkComplete={async () => {
                            await markItemComplete(media.id);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Shelf 3 — Completed */}
          {completedItems.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-[var(--mv-text)]">
                    Completed
                  </h3>
                  <span className="text-xs text-[var(--mv-muted)] tabular-nums">
                    ({completedItems.length})
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <SegmentedTabs
                    options={[
                      { id: "reel", label: "Reel", icon: Film },
                      { id: "grid", label: "Grid", icon: LayoutGrid },
                    ]}
                    value={completedViewMode}
                    onChange={setCompletedViewMode}
                    size="xs"
                    ariaLabel="Completed view mode"
                  />

                  {completedViewMode === "reel" && (
                    <button
                      type="button"
                      onClick={() => setIsFullscreen(true)}
                      aria-label="Enter fullscreen cinema mode"
                      title="Fullscreen cinema mode"
                      className="hidden md:flex items-center gap-1.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-3 py-1 text-xs font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:border-[var(--mv-accent)] transition-colors duration-150 cursor-pointer"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>Fullscreen</span>
                    </button>
                  )}
                </div>
              </div>

              {completedViewMode === "reel" ? (
                <div className="relative left-1/2 -translate-x-1/2 md:-translate-x-[calc(50%+3rem)] w-screen max-w-[100vw] overflow-hidden [mask-image:linear-gradient(to_right,transparent_0%,black_5%,black_95%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_5%,black_95%,transparent_100%)] md:[mask-image:linear-gradient(to_right,transparent_0%,black_104px,black_calc(100%-64px),transparent_100%)] md:[-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_104px,black_calc(100%-64px),transparent_100%)]">
                  <div className="relative h-[calc(100dvh-200px)] min-h-[460px] max-h-[580px] md:h-[calc(100dvh-165px)] md:min-h-[540px] md:max-h-none w-full">
                    {!isFullscreen ? (
                      <FlexCarousel
                        key={`reel-${category}-${isMobile ? "m" : "d"}`}
                        items={completedCarouselItems}
                        preset="liquid"
                        intro="none"
                        fit="portrait"
                        cardHeight={isMobile ? 0.44 : 0.62}
                        gap={isMobile ? 12 : 18}
                        radius={isMobile ? 10 : 12}
                        squeeze={isMobile ? 0.12 : 0.18}
                        focusOnClick={false}
                        captions
                        captureWheel={false}
                        onSelect={(_idx, item) => openMediaDetail(item?.media || item)}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-[var(--mv-muted)]">
                        Playing in fullscreen cinema mode...
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {completedItems.map((media) => (
                    <FramelessPosterCard
                      key={media.id}
                      media={media}
                      type="completed"
                      isFavorite={Boolean(media.favorite)}
                      onToggleFavorite={() => toggleFavorite(media.id)}
                      onOpenDetail={() => openMediaDetail(media)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Empty State when 0 items in all shelves for this format */}
          {inProgressItems.length === 0 &&
            plannedItems.length === 0 &&
            completedItems.length === 0 &&
            (effectiveSearchQuery.trim() ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] p-12 text-center text-sm text-[var(--mv-muted)]">
                <p>No titles found matching "{effectiveSearchQuery.trim()}".</p>
              </div>
            ) : (
              <StarterEmptyState
                category={category}
                totalLibraryCount={libraryItems.length}
              />
            ))}
        </div>
      ) : (
        /* ------------------------------------------------------------ */
        /* CLASSIC FILTER GRID LAYOUT                                   */
        /* ------------------------------------------------------------ */
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-1">
            <h2 className="text-sm font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)]">
              {category === "All" ? "Library" : category}
              {statusFilter !== "All Status"
                ? ` · ${classicStatuses.find((s) => s.id === statusFilter)?.label || statusFilter}`
                : ""}
            </h2>

            <div className="flex items-center gap-3">
              {statusFilter === "Completed" && classicFilteredMedia.length > 0 && (
                <div className="flex items-center gap-2">
                  <SegmentedTabs
                    options={[
                      { id: "reel", label: "Reel", icon: Film },
                      { id: "grid", label: "Grid", icon: LayoutGrid },
                    ]}
                    value={completedViewMode}
                    onChange={setCompletedViewMode}
                    size="xs"
                    ariaLabel="View mode"
                  />

                  {completedViewMode === "reel" && (
                    <button
                      type="button"
                      onClick={() => setIsFullscreen(true)}
                      aria-label="Enter fullscreen cinema mode"
                      title="Fullscreen cinema mode"
                      className="hidden md:flex items-center gap-1.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-3 py-1 text-xs font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:border-[var(--mv-accent)] transition-colors duration-150 cursor-pointer"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>Fullscreen</span>
                    </button>
                  )}
                </div>
              )}

              {(category !== "All" || statusFilter !== "All Status") && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory("All");
                    setStatusFilter("All Status");
                  }}
                  className="group inline-flex items-center gap-1 text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-accent-deep)] transition-colors cursor-pointer"
                >
                  <span>View all</span>
                  <ChevronRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform duration-150" />
                </button>
              )}

              <span className="text-xs text-[var(--mv-muted)] tabular-nums" aria-live="polite">
                <span className="tabular-nums font-semibold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)]">
                  {classicFilteredMedia.length}
                </span>{" "}
                {classicFilteredMedia.length === 1 ? "title" : "titles"}
              </span>
            </div>
          </div>

          {classicFilteredMedia.length ? (
            statusFilter === "Completed" && completedViewMode === "reel" ? (
              <div className="relative left-1/2 -translate-x-1/2 md:-translate-x-[calc(50%+3rem)] w-screen max-w-[100vw] overflow-hidden [mask-image:linear-gradient(to_right,transparent_0%,black_5%,black_95%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_5%,black_95%,transparent_100%)] md:[mask-image:linear-gradient(to_right,transparent_0%,black_104px,black_calc(100%-64px),transparent_100%)] md:[-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_104px,black_calc(100%-64px),transparent_100%)]">
                <div className="relative h-[calc(100dvh-200px)] min-h-[460px] max-h-[580px] md:h-[calc(100dvh-165px)] md:min-h-[540px] md:max-h-none w-full">
                  {!isFullscreen ? (
                    <FlexCarousel
                      key={`reel-${category}-${isMobile ? "m" : "d"}`}
                      items={completedCarouselItems}
                      preset="liquid"
                      intro="none"
                      fit="portrait"
                      cardHeight={isMobile ? 0.44 : 0.62}
                      gap={isMobile ? 12 : 18}
                      radius={isMobile ? 10 : 12}
                      squeeze={isMobile ? 0.12 : 0.18}
                      focusOnClick={false}
                      captions
                      captureWheel={false}
                      onSelect={(_idx, item) => openMediaDetail(item?.media || item)}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-[var(--mv-muted)]">
                      Playing in fullscreen cinema mode...
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {classicFilteredMedia.map((media) => (
                  <article
                    key={media.id}
                    onClick={() => openMediaDetail(media)}
                    className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-2 shadow-xs hover:-translate-y-0.5 hover:border-[var(--mv-accent)]/80 transition-all duration-200"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-black/40">
                      <img
                        src={
                          media.poster && !isInvalidPoster(media.poster)
                            ? media.poster
                            : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E"
                        }
                        alt={media.title}
                        className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                        onError={(e) => {
                          e.target.src =
                            "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E";
                        }}
                      />

                      {media.rating && (
                        <div className="absolute left-2 top-2 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-md">
                          <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
                          <span className="tabular-nums">{media.rating}</span>
                        </div>
                      )}

                      {(media.status === "Planned" || statusFilter === "Planned") && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await markItemComplete(media.id);
                          }}
                          aria-label="Mark as complete"
                          title="Mark as complete"
                          className="absolute right-9 top-2 grid h-6 w-6 place-items-center rounded-full border border-white/20 bg-black/50 text-white hover:text-emerald-400 hover:border-emerald-400/50 hover:bg-black/75 backdrop-blur-md transition-all duration-150 active:scale-90 cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(media.id);
                        }}
                        aria-label={
                          media.favorite
                            ? "Remove favorite"
                            : "Mark as favorite"
                        }
                        title={
                          media.favorite
                            ? "Favorite"
                            : "Mark as favorite"
                        }
                        className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md transition-colors duration-150 hover:bg-black/75 cursor-pointer"
                      >
                        <Heart
                          className={`h-3 w-3 transition-colors duration-150 ${
                            media.favorite
                              ? "fill-[var(--accent-crimson,#f43f5e)] text-[var(--accent-crimson,#f43f5e)]"
                              : "text-white"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex flex-1 flex-col justify-between pt-2">
                      <div>
                        <div className="flex items-center justify-between gap-1 text-[9px]">
                          <div className="flex items-center gap-1">
                            <span className="rounded-md bg-[var(--mv-accent-bg)] px-1.5 py-0.5 font-semibold text-[var(--mv-accent-deep)]">
                              {media.category}
                            </span>
                            {media.season && (
                              <span className="rounded-md border border-[var(--mv-border)] px-1 py-0.5 font-semibold text-[var(--mv-text)] tabular-nums">
                                S{media.season}
                              </span>
                            )}
                          </div>
                          <span className="text-[var(--mv-muted)] tabular-nums">
                            {media.status === "Completed" && media.completedAt
                              ? formatCompletedDate(media.completedAt, media.completedPrecision || "day")
                              : media.year}
                          </span>
                        </div>

                        <h3
                          className="mt-1 line-clamp-1 text-xs font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150"
                          title={media.title}
                        >
                          {media.title}
                        </h3>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-1">
                        <p className="line-clamp-1 text-[10px] text-[var(--mv-muted)]">
                          {Array.isArray(media.genres) ? media.genres.join(", ") : ""}
                        </p>
                        {(media.status === "Planned" || statusFilter === "Planned") && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await markItemComplete(media.id);
                            }}
                            className="shrink-0 inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-400 transition-colors duration-150 active:scale-95 cursor-pointer"
                            title="Mark as complete"
                          >
                            <Check className="h-2.5 w-2.5" />
                            <span>Complete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : !effectiveSearchQuery.trim() && statusFilter === "All Status" ? (
            <StarterEmptyState
              category={category}
              totalLibraryCount={libraryItems.length}
            />
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] p-12 text-center text-sm text-[var(--mv-muted)]">
              <p>No titles found matching your search and filter criteria.</p>
              {(category !== "All" || statusFilter !== "All Status") && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory("All");
                    setStatusFilter("All Status");
                  }}
                  className="mt-3 group inline-flex items-center gap-1 text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-accent-deep)] transition-colors cursor-pointer"
                >
                  <span>View all titles</span>
                  <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform duration-150" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. GLOBAL CATALOG RESULTS (When searching)                     */}
      {/* ============================================================== */}
      {activeTraktResults.length > 0 && (
        <div className="space-y-4 pt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mv-accent-deep)] uppercase tracking-wider">
                More to Add
              </span>
              <h3 className="text-xs font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] sm:text-sm">
                Global catalog results
              </h3>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-[var(--mv-muted)] tabular-nums">
                <span className="tabular-nums font-semibold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)]">
                  {activeTraktResults.length}
                </span>{" "}
                {activeTraktResults.length === 1 ? "match" : "matches"}
              </span>
              <a
                href={`https://trakt.tv/search?query=${encodeURIComponent(
                  effectiveSearchQuery.trim()
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-1 text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-accent-deep)] transition-colors"
                title="View on Trakt"
              >
                <span>Global</span>
                <ChevronRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform duration-150" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {activeTraktResults.map((media) => {
              const inLib =
                (media.id && libraryKeys.has(String(media.id))) ||
                (media.traktId && libraryKeys.has(String(media.traktId))) ||
                (media.title && libraryKeys.has(media.title.toLowerCase().trim()));

              return (
                <FramelessPosterCard
                  key={media.id}
                  media={media}
                  type="trakt"
                  inLibrary={inLib}
                  onOpenDetail={() => openMediaDetail(media)}
                  onAdd={async () => {
                    await addWatchlistItems([media]);
                  }}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. FULLSCREEN CINEMA REEL PORTAL                               */}
      {/* ============================================================== */}
      {isFullscreen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-40 flex flex-col bg-black/95 text-white backdrop-blur-md overflow-hidden select-none"
            role="dialog"
            aria-modal="true"
            aria-label="Completed titles cinema reel"
          >
            {/* Minimal Floating Top Bar */}
            <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-4 bg-gradient-to-b from-black/90 via-black/40 to-transparent">
              {/* Category Pills */}
              <div className="flex items-center gap-2 flex-nowrap overflow-x-auto no-scrollbar whitespace-nowrap scroll-smooth py-1 px-1 -mx-1 max-w-full [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {FORMATS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                      category === cat
                        ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                        : "bg-white/10 text-white/70 hover:bg-white/20 hover:text-white"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Right Controls: Count + Exit Button */}
              <div className="flex items-center gap-3">
                <span className="text-xs text-white/50 tabular-nums">
                  <span className="tabular-nums font-semibold tracking-[-0.04em] leading-[0.95] text-white">
                    {completedCarouselItems.length}
                  </span>{" "}
                  {completedCarouselItems.length === 1 ? "title" : "titles"}
                </span>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors duration-150 cursor-pointer"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Exit (Esc)</span>
                </button>
              </div>
            </header>

            {/* Fullscreen FlexCarousel Stage */}
            <div className="relative h-full w-full">
              <FlexCarousel
                key={`fullscreen-${category}`}
                items={completedCarouselItems}
                preset="liquid"
                intro="none"
                fit="portrait"
                cardHeight={0.64}
                gap={20}
                radius={14}
                squeeze={0.18}
                focusOnClick={false}
                captions
                onSelect={(_idx, item) => openMediaDetail(item?.media || item)}
              />
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
