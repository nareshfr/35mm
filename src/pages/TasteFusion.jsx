import { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  ChevronDown,
  Plus,
  Check,
  RotateCw,
  Search,
  SlidersHorizontal,
  Film,
} from "lucide-react";
import { currentUser, friendsList, allMedia } from "../data/mockData";
import { getSocialDirectory } from "../services/socialService";
import { getLibrary, addWatchlistItems, subscribeLibrary } from "../services/libraryStore";
import { computeTasteFusion } from "../services/tasteFusionEngine";
import { openMediaDetail } from "../services/mediaDetails";
import { resolveMediaPoster, isInvalidPoster } from "../services/posterHydration";

/**
 * Poster Thumbnail with Lightweight Dynamic Hydration
 * Uses monogram tile strictly as network safety net.
 */
function PosterThumbnail({ src, alt, title, item, className = "" }) {
  const [fallbackSrc, setFallbackSrc] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [prevSrc, setPrevSrc] = useState(src);

  if (src !== prevSrc) {
    setPrevSrc(src);
    setFallbackSrc(null);
    setHasError(false);
  }

  const displaySrc = fallbackSrc || src;
  const initial = (title || alt || "M").charAt(0).toUpperCase();

  const handleError = async () => {
    if (item && (!displaySrc || !displaySrc.includes("w342"))) {
      try {
        const resolved = await resolveMediaPoster(item);
        if (resolved?.poster && resolved.poster !== displaySrc) {
          setFallbackSrc(resolved.poster);
          return;
        }
      } catch {
        // fallback to monogram
      }
    }
    setHasError(true);
  };

  if (hasError || !displaySrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-3 text-center bg-[#181619] text-[var(--mv-text)] border border-black/10 dark:border-white/10 select-none shadow-xs shrink-0 ${className}`}
        title={title}
      >
        <span className="text-xl font-bold text-[#E58498] mb-1">{initial}</span>
        <span className="line-clamp-2 text-[10px] font-sans font-medium text-[var(--mv-muted)] leading-tight">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={displaySrc}
      alt={alt || title}
      loading="lazy"
      onError={handleError}
      className={`object-cover bg-[#181619] select-none shadow-xs shrink-0 ${className}`}
    />
  );
}

export default function TasteFusion({
  initialFriendId = "f1",
  onBack,
  onNavigate,
  onViewFriend,
}) {
  const [allFriends, setAllFriends] = useState(friendsList);
  const [selectedFriendId, setSelectedFriendId] = useState(initialFriendId);
  const [prevPropFriendId, setPrevPropFriendId] = useState(initialFriendId);
  if (initialFriendId !== prevPropFriendId) {
    setPrevPropFriendId(initialFriendId);
    setSelectedFriendId(initialFriendId);
  }

  const [userLibrary, setUserLibrary] = useState([]);
  const [fusionResult, setFusionResult] = useState(null);
  const [viewMode, setViewMode] = useState("shelves"); // 'shelves' | 'ledger'
  const [searchQuery, setSearchQuery] = useState("");
  const [tonightPickIdx, setTonightPickIdx] = useState(0);
  const [addedWatchlistIds, setAddedWatchlistIds] = useState(new Set());
  const [posterOverrides, setPosterOverrides] = useState({
    "fargo": "https://image.tmdb.org/t/p/w500/rtGARcEBb1m76ZfR7y6ZgqQh2lH.jpg",
    "better call saul": "https://image.tmdb.org/t/p/w500/fC2HDm5t0kHapG9FEdp2MD8zi02.jpg",
    "arcane": "https://image.tmdb.org/t/p/w500/fqldf2t8ztc9aiwn397FQ3jjYZ9.jpg",
    "arrival": "https://image.tmdb.org/t/p/w500/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg",
    "blade runner 2049": "https://image.tmdb.org/t/p/w500/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg",
    "interstellar": "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    "dune: part two": "https://image.tmdb.org/t/p/w500/8b8R8l88Qje9dn9OE8PY05Nxl1X.jpg",
  });
  const [tableSortKey, setTableSortKey] = useState("title");
  const [tableSortAsc, setTableSortAsc] = useState(true);

  // Load directory & initial library
  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [dir, lib] = await Promise.all([
          getSocialDirectory(),
          getLibrary(),
        ]);
        if (!active) return;

        if (dir && Array.isArray(dir.all) && dir.all.length > 0) {
          setAllFriends(dir.all);
        }
        setUserLibrary(lib || []);

        const existingWatchlist = new Set(
          (lib || [])
            .filter((m) => m.status === "Plan to Watch" || m.status === "Watchlist")
            .map((m) => (m.title || "").toLowerCase().trim())
        );
        setAddedWatchlistIds(existingWatchlist);
      } catch (err) {
        console.warn("[TasteFusion] loadData failed:", err);
      }
    }

    loadData();

    const unsub = subscribeLibrary((updatedLib) => {
      setUserLibrary(updatedLib || []);
      const existingWatchlist = new Set(
        (updatedLib || [])
          .filter((m) => m.status === "Plan to Watch" || m.status === "Watchlist")
          .map((m) => (m.title || "").toLowerCase().trim())
      );
      setAddedWatchlistIds(existingWatchlist);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const userLibraryTitles = useMemo(() => {
    return new Set(userLibrary.map((m) => (m.title || "").toLowerCase().trim()));
  }, [userLibrary]);

  const currentFriend = useMemo(() => {
    const found = allFriends.find((f) => f.id === selectedFriendId);
    return found || allFriends[0] || friendsList[0];
  }, [allFriends, selectedFriendId]);

  // Compute fusion metrics
  useEffect(() => {
    let active = true;

    computeTasteFusion(userLibrary, currentFriend, allMedia)
      .then((res) => {
        if (active) {
          setFusionResult(res);
          setTonightPickIdx(0);
        }
      })
      .catch((err) => {
        console.warn("[TasteFusion] computeTasteFusion failed:", err);
      });

    return () => {
      active = false;
    };
  }, [userLibrary, currentFriend]);

  const friendFirstName = currentFriend?.name?.split(" ")[0] || "Friend";

  const {
    overallMatchPct = 74,
    formatMatches = {},
    fusionArchetype = "Drama & Sci-Fi Curators",
    plainLanguageSummary = "You both love drama. You differ on psychological thriller.",
    shelves = {},
  } = fusionResult || {};

  const {
    watchTogether = [],
    stealFromFriend = [],
    youLoveFriendHasntSeen = [],
    mutualFavorites = [],
    biggestDisagreements = [],
  } = shelves;

  // Lightweight poster-hydration across all shelf items
  useEffect(() => {
    let active = true;
    const allItems = [
      ...watchTogether,
      ...stealFromFriend,
      ...youLoveFriendHasntSeen,
      ...mutualFavorites,
      ...biggestDisagreements,
    ];

    allItems.forEach(async (item) => {
      const key = (item.title || "").toLowerCase().trim();
      if (!key) return;
      if (!item.poster || isInvalidPoster(item.poster)) {
        try {
          const resolved = await resolveMediaPoster(item);
          if (active && resolved?.poster) {
            setPosterOverrides((prev) => {
              if (prev[key] === resolved.poster) return prev;
              return { ...prev, [key]: resolved.poster };
            });
          }
        } catch {
          // ignore
        }
      }
    });

    return () => {
      active = false;
    };
  }, [watchTogether, stealFromFriend, youLoveFriendHasntSeen, mutualFavorites, biggestDisagreements]);

  const handleAddWatchlist = async (e, item) => {
    e.stopPropagation();
    const titleKey = (item.title || "").toLowerCase().trim();
    if (addedWatchlistIds.has(titleKey)) return;

    try {
      await addWatchlistItems([
        {
          ...item,
          status: "Plan to Watch",
        },
      ]);
      setAddedWatchlistIds((prev) => new Set([...prev, titleKey]));
    } catch (err) {
      console.warn("Failed to add to watchlist:", err);
    }
  };

  // Tonight's Pick candidate pool (always >= 4 candidates)
  const tonightCandidates = useMemo(() => {
    if (watchTogether.length >= 4) return watchTogether;
    const combined = [...watchTogether, ...stealFromFriend];
    return combined.length > 0 ? combined : [{ title: "Arrival", year: 2016, category: "Movies", genres: ["Sci-Fi"] }];
  }, [watchTogether, stealFromFriend]);

  const tonightPick = tonightCandidates[tonightPickIdx % tonightCandidates.length];
  const tonightPickTitleKey = (tonightPick?.title || "").toLowerCase().trim();
  const isTonightPickInWatchlist =
    userLibraryTitles.has(tonightPickTitleKey) || addedWatchlistIds.has(tonightPickTitleKey);

  // Remaining unwatched candidates (for the Watch Together shelf, omitting the hero pick)
  const otherWatchTogether = useMemo(() => {
    if (watchTogether.length <= 1) return [];
    const currentHeroTitle = (tonightPick?.title || "").toLowerCase().trim();
    return watchTogether.filter(
      (item) => (item.title || "").toLowerCase().trim() !== currentHeroTitle
    );
  }, [watchTogether, tonightPick]);

  // Unified Media Tracklist for Ledger View
  const allMixItems = useMemo(() => {
    const list = [];
    const seenTitles = new Set();

    mutualFavorites.forEach((item) => {
      const key = (item.title || "").toLowerCase().trim();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        list.push({
          ...item,
          mixType: "mutual",
          vibe: "Mutual Favorite",
          userRatingVal: Number(item.userRating || 4.5),
          friendRatingVal: Number(item.friendRating || 4.5),
        });
      }
    });

    biggestDisagreements.forEach((item) => {
      const key = (item.title || "").toLowerCase().trim();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        list.push({
          ...item,
          mixType: "debates",
          vibe: `Rating Debate (${Math.abs(Number(item.userRating || 4) - Number(item.friendRating || 4)).toFixed(1)}★ gap)`,
          userRatingVal: Number(item.userRating || 4.5),
          friendRatingVal: Number(item.friendRating || 3.5),
        });
      }
    });

    stealFromFriend.forEach((item) => {
      const key = (item.title || "").toLowerCase().trim();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        list.push({
          ...item,
          mixType: "steal",
          vibe: `${friendFirstName}'s Pick`,
          userRatingVal: null,
          friendRatingVal: Number(item.friendRating || 4.5),
        });
      }
    });

    youLoveFriendHasntSeen.forEach((item) => {
      const key = (item.title || "").toLowerCase().trim();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        list.push({
          ...item,
          mixType: "youRecommend",
          vibe: "You Recommend",
          userRatingVal: Number(item.userRating || 4.5),
          friendRatingVal: null,
        });
      }
    });

    watchTogether.forEach((item) => {
      const key = (item.title || "").toLowerCase().trim();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        list.push({
          ...item,
          mixType: "watchTogether",
          vibe: `${item.fusionFitPct || 89}% Taste Overlap`,
          userRatingVal: null,
          friendRatingVal: null,
        });
      }
    });

    return list;
  }, [mutualFavorites, biggestDisagreements, stealFromFriend, youLoveFriendHasntSeen, watchTogether, friendFirstName]);

  // Filtered and sorted ledger items
  const filteredLedgerItems = useMemo(() => {
    let result = allMixItems;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (item) =>
          (item.title || "").toLowerCase().includes(q) ||
          (item.genres || []).some((g) => g.toLowerCase().includes(q)) ||
          (item.category || "").toLowerCase().includes(q) ||
          String(item.year || "").includes(q)
      );
    }

    const sorted = [...result];
    sorted.sort((a, b) => {
      let valA = a[tableSortKey];
      let valB = b[tableSortKey];

      if (tableSortKey === "userRating") {
        valA = a.userRatingVal ?? -1;
        valB = b.userRatingVal ?? -1;
      } else if (tableSortKey === "friendRating") {
        valA = a.friendRatingVal ?? -1;
        valB = b.friendRatingVal ?? -1;
      } else if (typeof valA === "string") {
        valA = valA.toLowerCase();
        valB = (valB || "").toLowerCase();
      }

      if (valA < valB) return tableSortAsc ? -1 : 1;
      if (valA > valB) return tableSortAsc ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [allMixItems, searchQuery, tableSortKey, tableSortAsc]);

  const toggleSort = (key) => {
    if (tableSortKey === key) {
      setTableSortAsc(!tableSortAsc);
    } else {
      setTableSortKey(key);
      setTableSortAsc(true);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-7 font-sans text-[var(--mv-text)] select-none px-4 pb-32 md:pb-12 w-full max-w-full overflow-hidden">
      {/* Top Micro-Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack || (() => onNavigate?.("Friends"))}
          aria-label="Go back"
          title="Back"
          className="h-[34px] w-[34px] rounded-full border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] flex items-center justify-center transition-all active:scale-95 outline-none focus:outline-none cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <span className="text-[11px] font-sans uppercase tracking-widest text-[var(--mv-muted)] opacity-75 truncate">
          35MM · TASTE FUSION
        </span>
      </div>

      {/* 1. SINGLE COMPACT HORIZONTAL HERO BAND (12-Col Grid) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pb-7 border-b border-black/10 dark:border-white/10">
        {/* Left Column (lg:col-span-7) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Row 1: Overlapping Avatars (36px) + Nrs × Friend ▾ */}
          <div className="flex items-center gap-3">
            <div className="relative inline-flex items-center shrink-0">
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="h-9 w-9 rounded-full border-2 border-[#E58498] object-cover shadow-xs ring-2 ring-[var(--mv-bg)]"
              />
              <button
                type="button"
                onClick={() => onViewFriend?.(currentFriend.id)}
                title={`View ${currentFriend.name}'s Profile`}
                className="-ml-2.5 focus-visible:ring-2 focus-visible:ring-[var(--mv-accent)] rounded-full focus:outline-none"
              >
                <img
                  src={currentFriend.avatar}
                  alt={currentFriend.name}
                  className="h-9 w-9 rounded-full border-2 border-[#38BDF8] object-cover shadow-xs ring-2 ring-[var(--mv-bg)] hover:scale-105 transition-transform"
                />
              </button>
            </div>

            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-[var(--mv-text)] inline-flex flex-wrap items-center gap-1.5">
              <span>{currentUser.name}</span>
              <span className="text-[var(--mv-muted)] font-normal mx-0.5">×</span>
              <div className="relative inline-flex items-center group cursor-pointer">
                <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-[var(--mv-text)] group-hover:text-[#38BDF8]">
                  {currentFriend.name}
                  <ChevronDown className="h-4 w-4 text-[var(--mv-muted)] group-hover:text-[#38BDF8] transition-colors" />
                </span>
                <select
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                  aria-label="Switch Friend"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
                >
                  {allFriends.map((f) => (
                    <option key={f.id} value={f.id} className="bg-[var(--mv-card)] text-[var(--mv-text)]">
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </h1>
          </div>

          {/* Row 2: Large 74% MATCH */}
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-5xl font-bold tracking-tighter tabular-nums leading-none text-[var(--mv-text)]">
              {overallMatchPct}%
            </span>
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--mv-muted)]">
              MATCH
            </span>
          </div>

          {/* Row 3: Dynamic Verdict + 4-Format Strip */}
          <div className="space-y-1.5 pt-0.5">
            <p className="text-xs sm:text-sm text-[var(--mv-muted)] leading-relaxed">
              <span className="font-semibold text-[var(--mv-text)]">{fusionArchetype}</span>
              <span className="mx-1.5 opacity-40">—</span>
              <span>{plainLanguageSummary}</span>
            </p>

            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums text-[var(--mv-muted)] opacity-75">
              <span>Movies {formatMatches.Movies ? `${formatMatches.Movies}%` : "—"}</span>
              <span>·</span>
              <span>Shows {formatMatches.Shows ? `${formatMatches.Shows}%` : "—"}</span>
              <span>·</span>
              <span>Books {formatMatches.Books ? `${formatMatches.Books}%` : "—"}</span>
              <span>·</span>
              <span>Manga {formatMatches.Manga ? `${formatMatches.Manga}%` : "—"}</span>
            </div>
          </div>
        </div>

        {/* Right Column (lg:col-span-5) — Unboxed Tonight's Pick Editorial Feature */}
        <div className="lg:col-span-5 flex justify-center lg:justify-end w-full">
          {tonightPick && (
            <div className="w-full max-w-sm flex items-start gap-4 mx-auto lg:mx-0">
              <div
                onClick={() => openMediaDetail(tonightPick)}
                className="w-24 shrink-0 aspect-[2/3] rounded-xl overflow-hidden cursor-pointer shadow-xs hover:opacity-90 transition-opacity bg-[#181619]"
              >
                <PosterThumbnail
                  src={posterOverrides[tonightPickTitleKey] || tonightPick.poster}
                  alt={tonightPick.title}
                  title={tonightPick.title}
                  item={tonightPick}
                  className="h-full w-full"
                />
              </div>

              <div className="min-w-0 flex-1 flex flex-col justify-between self-stretch py-0.5">
                <div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                    <Film className="h-3 w-3" />
                    <span>TONIGHT'S PICK · {((tonightPickIdx % tonightCandidates.length) + 1)}/{tonightCandidates.length}</span>
                  </div>

                  <h2
                    onClick={() => openMediaDetail(tonightPick)}
                    className="mt-1 text-base sm:text-lg font-bold tracking-tight text-[var(--mv-text)] line-clamp-1 hover:text-[var(--mv-accent)] cursor-pointer transition-colors"
                  >
                    {tonightPick.title}
                  </h2>

                  <p className="mt-0.5 text-xs text-[var(--mv-muted)] truncate tabular-nums">
                    {tonightPick.year} · {tonightPick.category || "Cinema"} · {tonightPick.genres?.slice(0, 2).join(", ") || "Drama"}
                  </p>

                  <div className="mt-2">
                    <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {tonightPick.fusionFitPct || 89}% Fit
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => handleAddWatchlist(e, tonightPick)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all outline-none focus:outline-none focus:ring-0 focus-visible:outline-none cursor-pointer ${
                      isTonightPickInWatchlist
                        ? "bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 cursor-default"
                        : "bg-[var(--mv-accent)] text-[var(--mv-active-text)] hover:opacity-90 active:scale-95 shadow-xs"
                    }`}
                  >
                    {isTonightPickInWatchlist ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>In Watchlist</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Watchlist</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setTonightPickIdx((prev) => prev + 1)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/5 dark:hover:bg-white/5 transition-all outline-none focus:outline-none focus:ring-0 focus-visible:outline-none cursor-pointer"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Next</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. TAB BAR (Highlights | All Titles) */}
      <div className="space-y-6 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-3">
          {/* Underline Switcher Tabs */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setViewMode("shelves")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none px-1 ${
                viewMode === "shelves"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>Highlights</span>
              {viewMode === "shelves" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setViewMode("ledger")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none px-1 ${
                viewMode === "ledger"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>All Titles ({allMixItems.length})</span>
              {viewMode === "ledger" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full" />
              )}
            </button>
          </div>

          {/* Search Input: ONLY shown on All Titles */}
          {viewMode === "ledger" && (
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--mv-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter titles..."
                className="w-full rounded-full border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 py-1.5 pl-8 pr-3 text-xs text-[var(--mv-text)] placeholder-[var(--mv-muted)]/60 outline-none focus:border-[var(--mv-accent)] transition-colors"
              />
            </div>
          )}
        </div>

        {/* TAB 1: HIGHLIGHTS (Frameless Posters Sleek Fixed-Width Grid) */}
        {viewMode === "shelves" && (
          <div className="space-y-10">
            {/* Shelf 1: Watch Together (On top in highlights) */}
            {(otherWatchTogether.length > 0 ? otherWatchTogether : watchTogether).length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mv-text)]">
                    Watch Together <span className="font-normal text-xs text-[var(--mv-muted)]">({(otherWatchTogether.length > 0 ? otherWatchTogether : watchTogether).length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-3 sm:gap-4">
                  {(otherWatchTogether.length > 0 ? otherWatchTogether : watchTogether).map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const inWatchlist = userLibraryTitles.has(titleKey) || addedWatchlistIds.has(titleKey);
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`watch-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#181619] shadow-xs">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          <button
                            type="button"
                            onClick={(e) => handleAddWatchlist(e, item)}
                            title={inWatchlist ? "In your watchlist" : "Add to watchlist"}
                            className={`absolute bottom-2 right-2 rounded-full p-1.5 backdrop-blur-md transition-all ${
                              inWatchlist
                                ? "bg-emerald-600/90 text-white"
                                : "bg-black/60 text-white/80 hover:bg-[var(--mv-accent)] hover:text-white opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            {inWatchlist ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          </button>
                        </div>
                        <div className="mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent)] transition-colors">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 text-[11px] tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                            {item.fusionFitPct || 89}% Fusion Fit
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shelf 2: Both Loved */}
            {mutualFavorites.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mv-text)]">
                    Both Loved <span className="font-normal text-xs text-[var(--mv-muted)]">({mutualFavorites.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-3 sm:gap-4">
                  {mutualFavorites.map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`both-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#181619] shadow-xs">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        </div>
                        <div className="mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent)] transition-colors">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--mv-muted)]">
                            <span className="text-[#E58498]">You {Number(item.userRating).toFixed(1)}</span>
                            <span className="mx-1 text-[var(--mv-muted)]/40">·</span>
                            <span className="text-[#38BDF8]">{friendFirstName} {Number(item.friendRating).toFixed(1)}</span>
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shelf 3: Steal from Friend */}
            {stealFromFriend.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mv-text)]">
                    Steal from {friendFirstName} <span className="font-normal text-xs text-[var(--mv-muted)]">({stealFromFriend.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-3 sm:gap-4">
                  {stealFromFriend.map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const inWatchlist = userLibraryTitles.has(titleKey) || addedWatchlistIds.has(titleKey);
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`steal-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#181619] shadow-xs">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          <button
                            type="button"
                            onClick={(e) => handleAddWatchlist(e, item)}
                            title={inWatchlist ? "In your watchlist" : "Add to watchlist"}
                            className={`absolute bottom-2 right-2 rounded-full p-1.5 backdrop-blur-md transition-all ${
                              inWatchlist
                                ? "bg-emerald-600/90 text-white"
                                : "bg-black/60 text-white/80 hover:bg-[var(--mv-accent)] hover:text-white opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            {inWatchlist ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          </button>
                        </div>
                        <div className="mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent)] transition-colors">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 text-[11px] tabular-nums text-[#38BDF8]">
                            {friendFirstName} ★ {Number(item.friendRating).toFixed(1)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shelf 4: Biggest Debates (Strictly delta >= 0.5★) */}
            {biggestDisagreements.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mv-text)]">
                    Biggest Debates <span className="font-normal text-xs text-[var(--mv-muted)]">({biggestDisagreements.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-3 sm:gap-4">
                  {biggestDisagreements.map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`debates-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#181619] shadow-xs">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        </div>
                        <div className="mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent)] transition-colors">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--mv-muted)]">
                            <span className="text-[#E58498] font-medium">{Number(item.userRating).toFixed(1)}★</span>
                            <span className="mx-1 text-[var(--mv-muted)]/40">vs</span>
                            <span className="text-[#38BDF8] font-medium">{Number(item.friendRating).toFixed(1)}★</span>
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: ALL TITLES (Clean, Borderless Hairline Table) */}
        {viewMode === "ledger" && (
          <div className="w-full">
            {filteredLedgerItems.length > 0 ? (
              <div className="w-full overflow-x-auto no-scrollbar scroll-smooth">
                <table className="w-full text-left border-collapse text-xs font-sans">
                  <thead>
                    <tr className="border-b border-black/10 dark:border-white/10 text-[11px] font-semibold text-[var(--mv-muted)]">
                      <th className="py-2.5 px-1.5 sm:py-3 sm:px-3 w-8 sm:w-10 text-center">#</th>
                      <th
                        className="py-2.5 px-1.5 sm:py-3 sm:px-3 cursor-pointer hover:text-[var(--mv-text)]"
                        onClick={() => toggleSort("title")}
                      >
                        TITLE {tableSortKey === "title" ? (tableSortAsc ? "↑" : "↓") : ""}
                      </th>
                      <th
                        className="py-2.5 px-1.5 sm:py-3 sm:px-3 hidden sm:table-cell cursor-pointer hover:text-[var(--mv-text)]"
                        onClick={() => toggleSort("category")}
                      >
                        FORMAT {tableSortKey === "category" ? (tableSortAsc ? "↑" : "↓") : ""}
                      </th>
                      <th className="py-2.5 px-1.5 sm:py-3 sm:px-3 hidden md:table-cell">MATCH</th>
                      <th className="py-2.5 px-1.5 sm:py-3 sm:px-3 w-10 sm:w-12 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {filteredLedgerItems.map((item, index) => {
                      const titleKey = (item.title || "").toLowerCase().trim();
                      const isInLibrary = userLibraryTitles.has(titleKey) || addedWatchlistIds.has(titleKey);
                      const posterSrc = posterOverrides[titleKey] || item.poster;

                      return (
                        <tr
                          key={`ledger-${item.id || item.title}-${index}`}
                          onClick={() => openMediaDetail(item)}
                          className="hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors group"
                        >
                          <td className="py-2 px-1.5 sm:py-3 sm:px-3 w-8 sm:w-10 text-center tabular-nums text-xs font-semibold text-[var(--mv-muted)] group-hover:text-[var(--mv-text)]">
                            {index + 1}
                          </td>

                          <td className="py-2 px-1.5 sm:py-3 sm:px-3">
                            <div className="flex items-center gap-2.5 sm:gap-3">
                              <PosterThumbnail
                                src={posterSrc}
                                alt={item.title}
                                title={item.title}
                                item={item}
                                className="h-12 w-8 sm:h-14 sm:w-10 rounded-md"
                              />
                              <div className="min-w-0">
                                <h4 className="line-clamp-1 text-sm font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent)] transition-colors">
                                  {item.title}
                                </h4>
                                <p className="mt-0.5 text-xs text-[var(--mv-muted)] truncate tabular-nums">
                                  {item.year} · {item.category || "Cinema"} · {item.genres?.slice(0, 2).join(", ") || "Drama"}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 hidden sm:table-cell text-[var(--mv-muted)]">
                            {item.category || "Cinema"}
                          </td>

                          <td className="py-3 px-3 hidden md:table-cell text-[var(--mv-muted)]">
                            <span className="inline-block px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/5 text-[11px]">
                              {item.vibe}
                            </span>
                          </td>

                          <td className="py-3 px-3 w-12 text-center">
                            {isInLibrary ? (
                              <span
                                title="In your library"
                                className="inline-flex h-7 w-7 items-center justify-center text-[var(--mv-muted)]/50 cursor-default select-none"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => handleAddWatchlist(e, item)}
                                title="Add to Watchlist"
                                className="h-7 w-7 rounded-full inline-flex items-center justify-center text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-16 text-center">
                <SlidersHorizontal className="mx-auto h-8 w-8 text-[var(--mv-muted)]/40 mb-2" />
                <p className="text-sm font-semibold text-[var(--mv-text)]">
                  No titles match the search filter.
                </p>
                <p className="text-xs text-[var(--mv-muted)] mt-1">
                  Try clearing your search query.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
