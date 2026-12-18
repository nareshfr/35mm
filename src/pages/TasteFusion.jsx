import { useState, useEffect, useMemo, useRef } from "react";
import {
  ArrowLeft,
  ChevronDown,
  Plus,
  Check,
  RotateCw,
  Search,
  SlidersHorizontal,
  Film,
  Share2,
  Lock,
  UserPlus,
} from "lucide-react";
import { currentUser, friendsList, allMedia } from "../data/mockData";
import { getSocialDirectory, getProfile, subscribeSocial } from "../services/socialService";
import { getLibrary, addWatchlistItems, subscribeLibrary } from "../services/libraryStore";
import { isRealSupabaseUser } from "../services/authService";
import { computeTasteFusion } from "../services/tasteFusionEngine";
import { openMediaDetail } from "../services/mediaDetails";
import { resolveMediaPoster, isInvalidPoster } from "../services/posterHydration";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import BlendStoryModal from "../components/BlendStoryModal";
import { toDbStatus } from "../utils/mediaStatus";
import CinemaLoader from "../components/CinemaLoader";

const EMPTY_OBJ = {};
const EMPTY_ARR = [];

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

  const displaySrc = sanitizeImageUrl(fallbackSrc || src);
  const initial = (title || alt || "M").charAt(0).toUpperCase();

  const handleError = async () => {
    if (item && (!displaySrc || !displaySrc.includes("w342"))) {
      try {
        const resolved = await resolveMediaPoster(item);
        const safeResolved = sanitizeImageUrl(resolved?.poster);
        if (safeResolved && safeResolved !== displaySrc) {
          setFallbackSrc(safeResolved);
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
        className={`flex flex-col items-center justify-center p-3 text-center bg-black/40 text-[var(--mv-text)] border border-black/10 dark:border-white/10 select-none shadow-xs shrink-0 ${className}`}
        title={title}
      >
        <span className="text-xl font-bold text-[var(--mv-accent-deep)] mb-1">{initial}</span>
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
      className={`object-cover bg-black/40 select-none shadow-xs shrink-0 ${className}`}
    />
  );
}

function languageNames(codes) {
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  return codes.map(code => {
    try { return names.of(code) || code; } catch { return code; }
  }).join(", ");
}

function MatchEvidence({ evidence, friendName }) {
  const { sharedTitleCount, sharedRatingCount, sharedFavoriteCount, avgRatingDelta,
    titleCounts, topLanguages, languageCounts, confidence, signals } = evidence;
  return (
    <details className="max-w-md text-xs leading-relaxed text-[var(--mv-muted)]">
      <summary className="cursor-pointer w-fit py-1 hover:text-[var(--mv-text)]">
        Why this match? · {confidence} confidence
      </summary>
      <div className="space-y-1 py-2">
        <p>Compared {titleCounts[0]} of your titles with {titleCounts[1]} of {friendName}’s. Watchlists are excluded.</p>
        <p>{sharedTitleCount
          ? `${sharedTitleCount} in common · ${sharedFavoriteCount} shared favorites · ${sharedRatingCount} rated by both`
          : "No shared titles yet. The estimate comes from patterns across your libraries."}
          {sharedRatingCount > 0 && ` · ${avgRatingDelta} average gap`}</p>
        {signals.languages != null ? (
          <>
            {signals.languages === 0 && signals.genres > 0 && (
              <p>You share some genres, but none of the known original languages overlap.</p>
            )}
            <p className="font-medium text-[var(--mv-text)]">Top original languages</p>
            <p>You · {languageNames(topLanguages[0])} ({languageCounts[0]} titles)<br />
              {friendName} · {languageNames(topLanguages[1])} ({languageCounts[1]} titles)</p>
          </>
        ) : <p>Too little language data to compare.</p>}
        <p>Shared ratings and favorites carry the most weight when available. We also compare genre combinations,
          languages, countries, themes, creators, formats and release decades.</p>
      </div>
    </details>
  );
}

export default function TasteFusion({
  initialFriendId = "f1",
  onBack,
  onNavigate,
  onViewFriend,
}) {
  const isRealUser = isRealSupabaseUser();
  const [allFriends, setAllFriends] = useState(() => (isRealUser ? [] : friendsList));
  const [selectedFriendId, setSelectedFriendId] = useState(() => {
    if (!isRealUser) return initialFriendId || "f1";
    return initialFriendId && initialFriendId !== "f1" ? initialFriendId : "";
  });
  const [prevPropFriendId, setPrevPropFriendId] = useState(initialFriendId);
  if (initialFriendId !== prevPropFriendId) {
    setPrevPropFriendId(initialFriendId);
    if (!isRealUser || (initialFriendId && initialFriendId !== "f1")) {
      setSelectedFriendId(initialFriendId || "");
    }
  }

  const [userLibrary, setUserLibrary] = useState([]);
  const [viewerProfile, setViewerProfile] = useState(currentUser);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [isHydratingFriend, setIsHydratingFriend] = useState(false);
  const [dataError, setDataError] = useState(false);
  const [fusionResult, setFusionResult] = useState(null);
  const [showStoryModal, setShowStoryModal] = useState(false);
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
  const [tabIndicatorStyle, setTabIndicatorStyle] = useState({ left: 0, width: 0 });
  const tabRefs = useRef({});
  const tabsContainerRef = useRef(null);
  const hydratedProfilesRef = useRef(new Map());
  const selectedFriendIdRef = useRef(selectedFriendId);
  const inFlightFusionRef = useRef({ key: "", promise: null });
  const [hydratedFriend, setHydratedFriend] = useState(null);

  useEffect(() => {
    selectedFriendIdRef.current = selectedFriendId;
  }, [selectedFriendId]);

  // Load directory, initial library, and initial target friend in one coordinated batch
  useEffect(() => {
    let active = true;

    let request = 0;
    async function loadData() {
      const id = ++request;
      try {
        const realMode = isRealSupabaseUser();
        const [dir, lib, prof] = await Promise.all([
          getSocialDirectory(),
          getLibrary(),
          getProfile().catch(() => null),
        ]);
        if (!active || id !== request) return;

        if (prof) {
          setViewerProfile(prof);
        }

        const pool = realMode
          ? Array.isArray(dir?.following)
            ? dir.following
            : []
          : Array.isArray(dir?.all) && dir.all.length > 0
          ? dir.all
          : friendsList;

        const explicitFromProp =
          initialFriendId && (!realMode || initialFriendId !== "f1")
            ? initialFriendId
            : "";
        const currentSel = selectedFriendIdRef.current;
        const explicitSel =
          currentSel && (!realMode || currentSel !== "f1") ? currentSel : "";
        const targetId = explicitSel || explicitFromProp || pool[0]?.id || "";

        let resolvedTargetId = targetId;
        let nextHydrated = null;

        if (targetId) {
          const cleanTarget = String(targetId).replace(/^@/, "").toLowerCase();
          const candidate =
            pool.find(
              (f) =>
                f.id === targetId ||
                String(f.handle || "").replace(/^@/, "").toLowerCase() === cleanTarget
            ) ||
            (Array.isArray(dir?.all)
              ? dir.all.find(
                  (f) =>
                    f.id === targetId ||
                    String(f.handle || "").replace(/^@/, "").toLowerCase() === cleanTarget
                )
              : null);

          if (realMode && (!candidate || candidate.isRealUser)) {
            const detailed = await getProfile(targetId).catch(() => null);
            if (!active || id !== request) return;
            if (detailed && !detailed.isOwnProfile) {
              nextHydrated = detailed;
              hydratedProfilesRef.current.set(targetId, detailed);
              if (detailed.id) hydratedProfilesRef.current.set(detailed.id, detailed);
              resolvedTargetId = detailed.id || targetId;
            } else if (candidate) {
              nextHydrated = candidate;
              resolvedTargetId = candidate.id || targetId;
            } else {
              // Unknown or non-existent target in Supabase mode: fall back to first followed friend if any, else empty state
              const fallbackFollowed = pool[0] || null;
              nextHydrated = fallbackFollowed;
              resolvedTargetId = fallbackFollowed?.id || "";
            }
          } else {
            nextHydrated = candidate || null;
            if (candidate?.id) resolvedTargetId = candidate.id;
          }
        }

        setDataError(false);
        setAllFriends(pool);
        setSelectedFriendId(resolvedTargetId);
        setHydratedFriend(nextHydrated);
        setUserLibrary(lib || []);

        const existingWatchlist = new Set(
          (lib || [])
            .filter((m) => toDbStatus(m.status) === "Planned")
            .map((m) => (m.title || "").toLowerCase().trim())
        );
        setAddedWatchlistIds(existingWatchlist);
      } catch (err) {
        if (active && id === request) setDataError(true);
        console.warn("[TasteFusion] loadData failed:", err);
      } finally {
        if (active && id === request) {
          setHasLoadedData(true);
        }
      }
    }

    loadData();

    const handleSocialUpdated = () => {
      hydratedProfilesRef.current.clear();
      inFlightFusionRef.current = { key: "", promise: null };
      loadData();
    };
    const unsubSocial = subscribeSocial(handleSocialUpdated);
    const unsub = subscribeLibrary(async () => {
      const items = await getLibrary();
      if (!active) return;
      setUserLibrary(items);
      setAddedWatchlistIds(new Set(items.filter((item) => toDbStatus(item.status) === "Planned")
        .map((item) => (item.title || "").toLowerCase().trim())));
    });

    return () => {
      active = false;
      unsub();
      unsubSocial();
    };
  }, [initialFriendId]);

  const userLibraryTitles = useMemo(() => {
    return new Set(userLibrary.map((m) => (m.title || "").toLowerCase().trim()));
  }, [userLibrary]);

  const currentFriend = useMemo(() => {
    if (!selectedFriendId) return null;
    const cleanSel = String(selectedFriendId).replace(/^@/, "").toLowerCase();
    if (
      hydratedFriend &&
      (hydratedFriend.id === selectedFriendId ||
        String(hydratedFriend.handle || "").replace(/^@/, "").toLowerCase() === cleanSel)
    ) {
      return hydratedFriend;
    }
    const found = allFriends.find(
      (f) =>
        f.id === selectedFriendId ||
        String(f.handle || "").replace(/^@/, "").toLowerCase() === cleanSel
    );
    if (found) return found;
    return isRealUser ? null : (allFriends[0] || friendsList[0]);
  }, [allFriends, selectedFriendId, hydratedFriend, isRealUser]);

  const selectableFriends = useMemo(() => {
    if (!currentFriend) return allFriends;
    if (allFriends.some((f) => f.id === currentFriend.id)) return allFriends;
    return [currentFriend, ...allFriends];
  }, [allFriends, currentFriend]);

  const handleSelectFriend = async (nextId) => {
    selectedFriendIdRef.current = nextId;
    setSelectedFriendId(nextId);
    setIsHydratingFriend(false);
    if (!nextId) {
      setHydratedFriend(null);
      return;
    }
    const cached = hydratedProfilesRef.current.get(nextId);
    if (cached) {
      setHydratedFriend(cached);
      return;
    }
    const found = allFriends.find((f) => f.id === nextId);
    if (!found || found.isRealUser) {
      setIsHydratingFriend(true);
      try {
        const prof = await getProfile(nextId);
        if (prof && !prof.isOwnProfile) {
          hydratedProfilesRef.current.set(nextId, prof);
          if (prof.id) hydratedProfilesRef.current.set(prof.id, prof);
          if (selectedFriendIdRef.current === nextId) setHydratedFriend(prof);
        }
      } catch {
        // keep found
      } finally {
        if (selectedFriendIdRef.current === nextId) setIsHydratingFriend(false);
      }
    } else {
      setHydratedFriend(null);
    }
  };

  const isLockedPrivate = Boolean(
    currentFriend &&
      currentFriend.isPrivate &&
      !currentFriend.isFollowing &&
      currentFriend.followStatus !== "accepted"
  );

  const fusionKey = useMemo(() => {
    const fields = i => [i.mediaKey, i.id, i.title, i.year, i.category, i.status, i.rating, i.favorite,
      i.genres, i.originalLanguage, i.originCountries, i.keywords, i.creators, i.tmdbId];
    return JSON.stringify([currentFriend?.id, userLibrary.map(fields),
      (currentFriend?.library || currentFriend?.favorites || []).map(fields)]);
  }, [userLibrary, currentFriend]);

  // Deduplicated Taste Fusion computation (fires strictly once per friend selection/data change)
  useEffect(() => {
    if (!hasLoadedData || isHydratingFriend || !currentFriend || isLockedPrivate) {
      return undefined;
    }

    let active = true;
    let promise;
    if (inFlightFusionRef.current.key === fusionKey && inFlightFusionRef.current.promise) {
      promise = inFlightFusionRef.current.promise;
    } else {
      promise = computeTasteFusion(userLibrary, currentFriend, allMedia);
      inFlightFusionRef.current = { key: fusionKey, promise };
    }

    promise
      .then((res) => {
        if (active) {
          setFusionResult({ key: fusionKey, data: res });
          setTonightPickIdx(0);
        }
      })
      .catch((err) => {
        if (inFlightFusionRef.current.key === fusionKey) {
          inFlightFusionRef.current = { key: "", promise: null };
        }
        if (active) setFusionResult({ key: fusionKey, error: true });
        console.warn("[TasteFusion] computeTasteFusion failed:", err);
      });

    return () => {
      active = false;
    };
  }, [hasLoadedData, isHydratingFriend, userLibrary, currentFriend, isLockedPrivate, fusionKey]);

  const effectiveFusionResult =
    !currentFriend || isLockedPrivate || fusionResult?.key !== fusionKey ? null : fusionResult.data;
  const friendFirstName = currentFriend?.name?.split(" ")[0] || "Friend";
  const friendHandle = String(
    currentFriend?.handle || currentFriend?.username || "user"
  )
    .trim()
    .replace(/^@/, "");

  const userHasZeroTitles = hasLoadedData && userLibrary.length === 0;
  const friendHasZeroTitles = Boolean(
    hasLoadedData &&
      currentFriend &&
      !isLockedPrivate &&
      !isHydratingFriend &&
      currentFriend.isRealUser &&
      Array.isArray(currentFriend.library) &&
      currentFriend.library.length === 0
  );
  const isInsufficientData = Boolean(
    effectiveFusionResult?.insufficientData || userHasZeroTitles || friendHasZeroTitles
  );

  const overallMatchPct =
    !currentFriend || isLockedPrivate || isInsufficientData
      ? null
      : effectiveFusionResult?.overallMatchPct ?? null;

  const [animatedMatchPct, setAnimatedMatchPct] = useState(0);
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (overallMatchPct === null || prefersReducedMotion) return undefined;
    const target = Math.max(0, Math.round(Number(overallMatchPct) || 0));
    const DURATION_MS = 750;
    let rafId = 0;
    let startTime = null;

    const tick = (now) => {
      if (startTime === null) startTime = now;
      const t = Math.min(1, (now - startTime) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedMatchPct(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [currentFriend?.id, overallMatchPct, prefersReducedMotion]);

  const displayedMatchPct =
    overallMatchPct === null
      ? null
      : prefersReducedMotion
      ? Math.round(Number(overallMatchPct) || 0)
      : animatedMatchPct;
  const formatMatches = effectiveFusionResult?.formatMatches || EMPTY_OBJ;
  const explainability = effectiveFusionResult?.explainability || EMPTY_OBJ;
  const shelves = effectiveFusionResult?.shelves || EMPTY_OBJ;

  const {
    watchTogether = EMPTY_ARR,
    stealFromFriend = EMPTY_ARR,
    youLoveFriendHasntSeen = EMPTY_ARR,
    mutualFavorites = EMPTY_ARR,
    biggestDisagreements = EMPTY_ARR,
  } = shelves;

  const sharedItemsPool = useMemo(() => {
    const merged = [...mutualFavorites, ...biggestDisagreements];
    const seen = new Set();
    const out = [];
    for (const item of merged) {
      const key = (item?.title || "").toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const catalogMatch = allMedia.find(
        (m) => (m.title || "").toLowerCase().trim() === key
      );
      out.push({
        ...item,
        poster: posterOverrides[key] || item.poster || catalogMatch?.poster,
        backdrop: item.backdrop || catalogMatch?.backdrop || posterOverrides[key] || item.poster,
      });
    }
    return out;
  }, [mutualFavorites, biggestDisagreements, posterOverrides]);

  const sharedCount = Number(explainability?.sharedTitleCount ?? sharedItemsPool.length ?? 0);
  const topSharedTitle = mutualFavorites[0]?.title || "";

  const formatStatsOnly = useMemo(() => {
    const parts = [];
    if (formatMatches.Movies != null) parts.push(`MOV ${formatMatches.Movies}%`);
    if (formatMatches.Shows != null) parts.push(`TV ${formatMatches.Shows}%`);
    if (formatMatches.Books != null) parts.push(`BKS ${formatMatches.Books}%`);
    if (formatMatches.Manga != null) parts.push(`MNG ${formatMatches.Manga}%`);
    return parts.join(" · ");
  }, [formatMatches]);

  const activeFormatStatLine = [
    formatStatsOnly, sharedCount > 0 && `${sharedCount} SHARED`,
  ].filter(Boolean).join(" · ");

  const storySharedStills = useMemo(() => {
    if (sharedItemsPool.length > 0) {
      return sharedItemsPool.slice(0, 6).map((item) => ({
        ...item,
        poster: sanitizeImageUrl(item.poster),
        backdrop: sanitizeImageUrl(item.backdrop || item.poster),
      }));
    }
    const fallbackPool = [...watchTogether, ...stealFromFriend];
    return fallbackPool.slice(0, 4).map((item) => {
      const key = (item?.title || "").toLowerCase().trim();
      const catalogMatch = allMedia.find(
        (m) => (m.title || "").toLowerCase().trim() === key
      );
      const safePoster = sanitizeImageUrl(
        posterOverrides[key] || item.poster || catalogMatch?.poster
      );
      return {
        ...item,
        poster: safePoster,
        backdrop:
          sanitizeImageUrl(item.backdrop || catalogMatch?.backdrop) || safePoster,
      };
    });
  }, [sharedItemsPool, watchTogether, stealFromFriend, posterOverrides]);

  // Lightweight poster-hydration across all shelf items
  useEffect(() => {
    if (!currentFriend || isLockedPrivate) return undefined;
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
          const safePoster = sanitizeImageUrl(resolved?.poster);
          if (active && safePoster) {
            setPosterOverrides((prev) => {
              if (prev[key] === safePoster) return prev;
              return { ...prev, [key]: safePoster };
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
  }, [currentFriend, isLockedPrivate, watchTogether, stealFromFriend, youLoveFriendHasntSeen, mutualFavorites, biggestDisagreements]);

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

  // Tonight's Pick candidate pool (never computed for locked private or missing friend)
  const tonightCandidates = useMemo(() => {
    if (!currentFriend || isLockedPrivate || !effectiveFusionResult) return [];
    if (watchTogether.length >= 4) return watchTogether;
    return [...watchTogether, ...stealFromFriend];
  }, [currentFriend, isLockedPrivate, effectiveFusionResult, watchTogether, stealFromFriend]);

  const tonightPick =
    tonightCandidates.length > 0
      ? tonightCandidates[tonightPickIdx % tonightCandidates.length]
      : null;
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
          vibe: `${item.fusionFitPct ?? 0}% Taste Overlap`,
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

  // Sliding underline tab indicator measurement
  useEffect(() => {
    const updateIndicator = () => {
      const currentTab = tabRefs.current[viewMode];
      const container = tabsContainerRef.current;
      if (currentTab && container) {
        const containerRect = container.getBoundingClientRect();
        const tabRect = currentTab.getBoundingClientRect();
        setTabIndicatorStyle({
          left: tabRect.left - containerRect.left,
          width: tabRect.width,
        });
      }
    };
    updateIndicator();
    const timer = setTimeout(updateIndicator, 50);
    window.addEventListener("resize", updateIndicator);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", updateIndicator);
    };
  }, [viewMode, allMixItems.length]);

  const safeViewerAvatar =
    sanitizeImageUrl(viewerProfile.avatar) || currentUser.avatar;
  const safeFriendAvatar =
    sanitizeImageUrl(currentFriend?.avatar) || currentUser.avatar;
  const canShareBlend = Boolean(
    hasLoadedData && currentFriend && !isLockedPrivate && overallMatchPct !== null
  );
  const safeTonightBackdrop = sanitizeImageUrl(
    posterOverrides[tonightPickTitleKey] || tonightPick?.poster
  );

  if (dataError || (fusionResult?.key === fusionKey && fusionResult.error && !isLockedPrivate)) {
    return <p role="alert" className="py-12 text-center">Taste Fusion couldn’t load this comparison.</p>;
  }
  if (!hasLoadedData || isHydratingFriend || (currentFriend && !isLockedPrivate && !effectiveFusionResult && !isInsufficientData)) {
    return <CinemaLoader context="fusion" />;
  }

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 overflow-x-clip w-full space-y-6 sm:space-y-8 font-sans text-[var(--mv-text)] select-none pb-32 md:pb-12">
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack || (() => onNavigate?.("Friends"))}
          aria-label="Go back"
          title="Back"
          className="h-8 w-8 rounded-full border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center transition-colors duration-150 active:scale-95 outline-none focus:outline-none cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <span className="hidden sm:inline font-space-mono text-[11px] uppercase tracking-widest text-[var(--mv-muted)] opacity-75 truncate">
          35MM · TASTE FUSION
        </span>

        <button
          type="button"
          disabled={!canShareBlend}
          onClick={() => {
            if (canShareBlend) setShowStoryModal(true);
          }}
          className={`inline-flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-gradient-to-b from-[#e11d48] to-[#be123c] px-3.5 py-1.5 text-xs font-bold text-white shadow-[0_0_24px_-4px_rgba(225,29,72,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all outline-none focus:outline-none shrink-0 ${
            canShareBlend
              ? "hover:brightness-105 active:scale-95 cursor-pointer"
              : "opacity-45 cursor-not-allowed"
          }`}
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>Share Story</span>
        </button>
      </div>

      {/* Empty State: Real user with 0 friends */}
      {hasLoadedData && !currentFriend && (
        <section className="py-16 sm:py-24 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] backdrop-blur-md">
            <UserPlus className="h-5 w-5 text-[var(--mv-accent-deep)]" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[var(--mv-text)]">
            Follow a friend to unlock Taste Fusion
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--mv-muted)]">
            Compare compatibility scores, shared favourites, and tonight&apos;s picks once you follow someone.
          </p>
          <button
            type="button"
            onClick={() => onNavigate?.("Friends")}
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 px-4 py-2 text-xs font-semibold shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Find friends</span>
          </button>
        </section>
      )}

      {/* Locked Private Account State */}
      {hasLoadedData && currentFriend && isLockedPrivate && (
        <>
          <section className="space-y-6 pb-4">
            <div className="flex items-center gap-3">
              <div className="relative inline-flex items-center shrink-0">
                <img
                  src={safeViewerAvatar}
                  alt={viewerProfile.name || currentUser.name}
                  className="h-10 w-10 rounded-full ring-2 ring-[#e11d48]/80 border-2 border-[var(--mv-bg)] object-cover shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => onViewFriend?.(currentFriend.id)}
                  title={`View ${currentFriend.name}'s Profile`}
                  className="-ml-3 focus-visible:ring-2 focus-visible:ring-white/80 rounded-full focus:outline-none"
                >
                  <img
                    src={safeFriendAvatar}
                    alt={currentFriend.name}
                    className="h-10 w-10 rounded-full ring-2 ring-zinc-300 dark:ring-white/85 border-2 border-[var(--mv-bg)] object-cover shadow-xs hover:opacity-90 transition-opacity duration-150"
                  />
                </button>
              </div>

              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-[var(--mv-text)] inline-flex flex-wrap items-center gap-2 min-w-0">
                <span className="truncate">{viewerProfile.name || currentUser.name}</span>
                <span className="text-[var(--mv-muted)] font-normal">×</span>
                <div className="relative inline-flex items-center group cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-150 text-[var(--mv-text)] group-hover:text-[#e11d48]">
                    {currentFriend.name}
                    <ChevronDown className="h-4 w-4 text-[var(--mv-muted)] group-hover:text-[#e11d48] transition-colors duration-150" />
                  </span>
                  <select
                    value={selectedFriendId}
                    onChange={(e) => handleSelectFriend(e.target.value)}
                    aria-label="Switch friend"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
                  >
                    {selectableFriends.map((f) => (
                      <option key={f.id} value={f.id} className="bg-[var(--mv-card)] text-[var(--mv-text)]">
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </h1>
            </div>
          </section>

          <section className="py-16 sm:py-20 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] backdrop-blur-md">
              <Lock className="h-5 w-5 text-[var(--mv-text)]" />
            </div>
            <h2 className="mt-4 text-base font-bold text-[var(--mv-text)]">
              This account is private — Follow @{friendHandle} to unlock Taste Fusion
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--mv-muted)]">
              Taste Fusion compatibility and shared shelves are hidden until your follow request is accepted.
            </p>
            {onViewFriend && (
              <button
                type="button"
                onClick={() => onViewFriend(currentFriend.id)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 px-4 py-2 text-xs font-semibold shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
              >
                <span>View @{friendHandle}</span>
              </button>
            )}
          </section>
        </>
      )}

      {/* Active Unlocked Taste Fusion */}
      {hasLoadedData && currentFriend && !isLockedPrivate && (
        <>
      {/* 1. BALANCED 12-COLUMN HERO GRID */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pb-4">
        {/* Left Column (lg:col-span-7) */}
        <div className="lg:col-span-7 min-w-0 space-y-4">
          {/* Row 1: Blended Overlapping PFPs (40px) + User × Friend */}
          <div className="flex items-center gap-3">
            <div className="relative inline-flex items-center shrink-0">
              <img
                src={safeViewerAvatar}
                alt={viewerProfile.name || currentUser.name}
                className="h-10 w-10 rounded-full ring-2 ring-[#e11d48]/80 border-2 border-[var(--mv-bg)] object-cover shadow-xs"
              />
              <button
                type="button"
                onClick={() => onViewFriend?.(currentFriend.id)}
                title={`View ${currentFriend.name}'s Profile`}
                className="-ml-3 focus-visible:ring-2 focus-visible:ring-white/80 rounded-full focus:outline-none"
              >
                <img
                  src={safeFriendAvatar}
                  alt={currentFriend.name}
                  className="h-10 w-10 rounded-full ring-2 ring-zinc-300 dark:ring-white/85 border-2 border-[var(--mv-bg)] object-cover shadow-xs hover:opacity-90 transition-opacity duration-150"
                />
              </button>
            </div>

            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-[var(--mv-text)] inline-flex flex-wrap items-center gap-2 min-w-0">
              <span className="truncate">{viewerProfile.name || currentUser.name}</span>
              <span className="text-[var(--mv-muted)] font-normal">×</span>
              <div className="relative inline-flex items-center group cursor-pointer">
                <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-150 text-[var(--mv-text)] group-hover:text-[#e11d48]">
                  {currentFriend.name}
                  <ChevronDown className="h-4 w-4 text-[var(--mv-muted)] group-hover:text-[#e11d48] transition-colors duration-150" />
                </span>
                <select
                  value={selectedFriendId}
                  onChange={(e) => handleSelectFriend(e.target.value)}
                  aria-label="Switch friend"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
                >
                  {selectableFriends.map((f) => (
                    <option key={f.id} value={f.id} className="bg-[var(--mv-card)] text-[var(--mv-text)]">
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </h1>
          </div>

          {/* Row 2: Unbounded Display Match % + TASTE MATCH */}
          <div className="flex flex-wrap items-baseline gap-3 pt-1">
            <span
              className="text-5xl sm:text-6xl font-bold tracking-[-0.03em] tabular-nums leading-none text-[var(--mv-text)]"
              style={{ fontFamily: "'Unbounded', sans-serif" }}
            >
              {displayedMatchPct !== null ? `${displayedMatchPct}%` : "—%"}
            </span>
            <span className="font-space-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#e11d48]">
              TASTE MATCH
            </span>
          </div>

          {/* Row 3: Real Shared Title Anchor + Space Mono Overlap Micro-Stats */}
          <div className="space-y-1.5 pt-1">
            {sharedCount > 0 && topSharedTitle && (
              <p className="text-xs sm:text-sm text-[var(--mv-muted)] leading-relaxed">
                Brought together by{" "}
                <span className="font-semibold text-[var(--mv-text)]">
                  {topSharedTitle}
                </span>
              </p>
            )}

            {explainability.confidence && (
              <MatchEvidence evidence={explainability} friendName={friendFirstName} />
            )}
            {activeFormatStatLine && (
              <div className="font-space-mono text-[11px] uppercase tracking-wider tabular-nums text-[var(--mv-muted)] opacity-80">
                {activeFormatStatLine}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (lg:col-span-5) — Compact Aligned Tonight's Pick Card */}
        <div className="lg:col-span-5 min-w-0 flex justify-center lg:justify-end w-full">
          {tonightPick && (
            <div className="relative w-full max-w-md lg:ml-auto rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] p-4 sm:p-5 shadow-xs">
              {/* Subtle blurred atmospheric tint pulled from active pick poster */}
              <div
                className="absolute inset-0 bg-cover bg-center blur-2xl opacity-15 pointer-events-none transition-all duration-700 ease-out scale-110"
                style={{
                  backgroundImage: safeTonightBackdrop
                    ? `url(${safeTonightBackdrop})`
                    : undefined,
                }}
              />

              <div className="relative z-10 flex items-start gap-4">
                <div
                  onClick={() => openMediaDetail(tonightPick)}
                  className="w-24 shrink-0 aspect-[2/3] rounded-xl overflow-hidden cursor-pointer shadow-xs border border-black/10 dark:border-white/10 hover:opacity-90 transition-opacity duration-150 bg-black/40"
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
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                      <Film className="h-3 w-3 shrink-0" />
                      <span className="truncate">Tonight's pick · <span className="tabular-nums">{((tonightPickIdx % tonightCandidates.length) + 1)}/{tonightCandidates.length}</span></span>
                    </div>

                    <h2
                      onClick={() => openMediaDetail(tonightPick)}
                      className="mt-1 text-base sm:text-lg font-bold tracking-tight text-[var(--mv-text)] line-clamp-1 hover:text-[var(--mv-accent-deep)] cursor-pointer transition-colors duration-150"
                    >
                      {tonightPick.title}
                    </h2>

                    <p className="mt-1 text-xs text-[var(--mv-muted)] truncate tabular-nums">
                      {tonightPick.year} · {tonightPick.category || "Cinema"} · {tonightPick.genres?.slice(0, 2).join(", ") || "Drama"}
                    </p>

                    <div className="mt-2">
                      <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold bg-[var(--mv-accent)]/15 text-[var(--mv-accent-deep)] tabular-nums">
                        {tonightPick.fusionFitPct ?? 0}% fit
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => handleAddWatchlist(e, tonightPick)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-150 outline-none focus:outline-none focus:ring-0 focus-visible:outline-none cursor-pointer ${
                        isTonightPickInWatchlist
                          ? "border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-[var(--mv-muted)] cursor-default"
                          : "bg-[var(--mv-accent)] text-[var(--mv-active-text)] hover:opacity-90 active:scale-[0.98] shadow-xs"
                      }`}
                    >
                      {isTonightPickInWatchlist ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>In watchlist</span>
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-150 active:scale-[0.98] outline-none focus:outline-none focus:ring-0 focus-visible:outline-none cursor-pointer"
                    >
                      <RotateCw className="h-3 w-3" />
                      <span>Next</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. TAB BAR (Highlights | All Titles) with Sleek Flush Underline Tabs */}
      {isInsufficientData ? (
        <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] p-6 sm:p-8 text-center space-y-4">
          <p className="text-sm text-[var(--mv-muted)] max-w-md mx-auto leading-relaxed">
            {userHasZeroTitles
              ? `Log at least 1 title in your archive to unlock Taste Fusion with @${friendHandle}.`
              : "Both people need a completed or in-progress title. Watchlist entries don’t count."}
          </p>
          {userHasZeroTitles && (
            <button
              type="button"
              onClick={() => onNavigate?.("My Library")}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--mv-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--mv-accent-hover)] active:scale-95 transition-all outline-none focus:outline-none cursor-pointer shadow-xs"
            >
              <span>Go to Library</span>
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-6 pt-2">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
            {/* Clean, flush editorial underline tabs */}
            <div
              ref={tabsContainerRef}
              role="tablist"
              aria-label="Taste Fusion view mode"
              className="relative flex items-center gap-6 sm:gap-8 -mb-[1px]"
            >
              <button
                ref={(el) => {
                  if (el) tabRefs.current["shelves"] = el;
                }}
                type="button"
                role="tab"
                aria-selected={viewMode === "shelves"}
                onClick={() => setViewMode("shelves")}
                className={`relative pb-3 text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                  viewMode === "shelves"
                    ? "text-[var(--mv-text)]"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                Highlights
              </button>

              <button
                ref={(el) => {
                  if (el) tabRefs.current["ledger"] = el;
                }}
                type="button"
                role="tab"
                aria-selected={viewMode === "ledger"}
                onClick={() => setViewMode("ledger")}
                className={`relative pb-3 text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                  viewMode === "ledger"
                    ? "text-[var(--mv-text)]"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                All Titles · <span className="tabular-nums font-normal">{allMixItems.length}</span>
              </button>

              {/* Smooth sliding 2px pink bottom indicator */}
              <div
                className="absolute bottom-0 left-0 h-[2px] bg-[var(--mv-accent)] pointer-events-none"
                style={{
                  transform: `translateX(${tabIndicatorStyle.left}px)`,
                  width: `${tabIndicatorStyle.width}px`,
                  transition:
                    "transform 250ms cubic-bezier(0.34, 1.35, 0.64, 1), width 250ms cubic-bezier(0.34, 1.35, 0.64, 1)",
                }}
              />
            </div>

            {/* Search Input: ONLY shown on All Titles */}
            {viewMode === "ledger" && (
              <div className="relative w-full sm:w-56 mb-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--mv-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter titles..."
                  className="w-full rounded-lg border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 py-1.5 pl-8 pr-3 text-xs text-[var(--mv-text)] placeholder-[var(--mv-muted)]/60 outline-none focus:border-[var(--mv-accent)] transition-colors duration-150"
                />
              </div>
            )}
          </div>
        </div>

        {/* TAB 1: HIGHLIGHTS (Frameless Posters Sleek Fixed-Width Grid) */}
        {viewMode === "shelves" && (
          <div className="space-y-8 sm:space-y-10">
            {/* Shelf 1: Watch together */}
            {(otherWatchTogether.length > 0 ? otherWatchTogether : watchTogether).length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold tracking-tight text-[var(--mv-text)]">
                    Watch together <span className="font-normal text-xs text-[var(--mv-muted)] tabular-nums">({(otherWatchTogether.length > 0 ? otherWatchTogether : watchTogether).length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-2 sm:gap-4">
                  {(otherWatchTogether.length > 0 ? otherWatchTogether : watchTogether).map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const inWatchlist = userLibraryTitles.has(titleKey) || addedWatchlistIds.has(titleKey);
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`watch-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col hover:-translate-y-0.5 transition-all duration-200"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-black/40 shadow-xs border border-black/10 dark:border-white/10 group-hover:border-black/25 dark:group-hover:border-white/25 transition-all duration-200">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                          />
                          <button
                            type="button"
                            onClick={(e) => handleAddWatchlist(e, item)}
                            title={inWatchlist ? "In your watchlist" : "Add to watchlist"}
                            className={`absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 rounded-md p-1 sm:p-1.5 backdrop-blur-md transition-colors duration-150 ${
                              inWatchlist
                                ? "bg-zinc-900/90 text-white dark:bg-white/90 dark:text-zinc-900"
                                : "bg-black/60 text-white/80 hover:bg-[var(--mv-accent)] hover:text-white opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            {inWatchlist ? <Check className="h-2.5 w-2.5 sm:h-3 sm:w-3" /> : <Plus className="h-2.5 w-2.5 sm:h-3 sm:w-3" />}
                          </button>
                        </div>
                        <div className="mt-1.5 sm:mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-[11px] sm:text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] tabular-nums text-[var(--mv-accent-deep)] font-medium">
                            {item.fusionFitPct ?? 0}% fit
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shelf 2: Both loved */}
            {mutualFavorites.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold tracking-tight text-[var(--mv-text)]">
                    Both loved <span className="font-normal text-xs text-[var(--mv-muted)] tabular-nums">({mutualFavorites.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-2 sm:gap-4">
                  {mutualFavorites.map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`both-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col hover:-translate-y-0.5 transition-all duration-200"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-black/40 shadow-xs border border-black/10 dark:border-white/10 group-hover:border-black/25 dark:group-hover:border-white/25 transition-all duration-200">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                          />
                        </div>
                        <div className="mt-1.5 sm:mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-[11px] sm:text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] tabular-nums text-[var(--mv-muted)]">
                            <span className="text-[var(--mv-accent-deep)] font-medium">You {Number(item.userRating).toFixed(1)}★</span>
                            <span className="mx-1 text-[var(--mv-muted)]/40">·</span>
                            <span className="text-cyan-600 dark:text-cyan-400 font-medium">{friendFirstName} {Number(item.friendRating).toFixed(1)}★</span>
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shelf 3: Steal from {friendFirstName} */}
            {stealFromFriend.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold tracking-tight text-[var(--mv-text)]">
                    Steal from {friendFirstName} <span className="font-normal text-xs text-[var(--mv-muted)] tabular-nums">({stealFromFriend.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-2 sm:gap-4">
                  {stealFromFriend.map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const inWatchlist = userLibraryTitles.has(titleKey) || addedWatchlistIds.has(titleKey);
                    const posterSrc = posterOverrides[titleKey] || item.poster;

                    return (
                      <div
                        key={`steal-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col hover:-translate-y-0.5 transition-all duration-200"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-black/40 shadow-xs border border-black/10 dark:border-white/10 group-hover:border-black/25 dark:group-hover:border-white/25 transition-all duration-200">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                          />
                          <button
                            type="button"
                            onClick={(e) => handleAddWatchlist(e, item)}
                            title={inWatchlist ? "In your watchlist" : "Add to watchlist"}
                            className={`absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 rounded-md p-1 sm:p-1.5 backdrop-blur-md transition-colors duration-150 ${
                              inWatchlist
                                ? "bg-zinc-900/90 text-white dark:bg-white/90 dark:text-zinc-900"
                                : "bg-black/60 text-white/80 hover:bg-[var(--mv-accent)] hover:text-white opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            {inWatchlist ? <Check className="h-2.5 w-2.5 sm:h-3 sm:w-3" /> : <Plus className="h-2.5 w-2.5 sm:h-3 sm:w-3" />}
                          </button>
                        </div>
                        <div className="mt-1.5 sm:mt-2 flex flex-col">
                          <h4 className="line-clamp-1 text-[11px] sm:text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
                            {item.title}
                          </h4>
                          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] tabular-nums text-cyan-600 dark:text-cyan-400 font-medium">
                            {friendFirstName} ★ {Number(item.friendRating).toFixed(1)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shelf 4: Biggest debates */}
            {biggestDisagreements.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold tracking-tight text-[var(--mv-text)]">
                    Biggest debates <span className="font-normal text-xs text-[var(--mv-muted)] tabular-nums">({biggestDisagreements.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(135px,155px))] gap-2 sm:gap-4">
                  {biggestDisagreements.map((item) => {
                    const titleKey = (item.title || "").toLowerCase().trim();
                    const posterSrc = posterOverrides[titleKey] || item.poster;
                    const gap = item.delta !== undefined
                      ? item.delta
                      : Math.abs(Number(item.userRating || 0) - Number(item.friendRating || 0));

                    return (
                      <div
                        key={`debates-${item.id || item.title}`}
                        onClick={() => openMediaDetail(item)}
                        className="group cursor-pointer flex flex-col hover:-translate-y-0.5 transition-all duration-200"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-black/40 shadow-xs border border-black/10 dark:border-white/10 group-hover:border-black/25 dark:group-hover:border-white/25 transition-all duration-200">
                          <PosterThumbnail
                            src={posterSrc}
                            alt={item.title}
                            title={item.title}
                            item={item}
                            className="h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                          />
                        </div>
                        <div className="mt-1.5 sm:mt-2 flex flex-col">
                          <div className="flex items-center justify-between gap-1">
                            <h4 className="line-clamp-1 text-[11px] sm:text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
                              {item.title}
                            </h4>
                            {gap >= 0.5 && (
                              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#e11d48] bg-[#e11d48]/10 px-1.5 py-0.5 rounded">
                                Hot Take
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] tabular-nums text-[var(--mv-muted)]">
                            <span className="text-[var(--mv-accent-deep)] font-medium">You {Number(item.userRating).toFixed(1)}★</span>
                            <span className="mx-1 text-[var(--mv-muted)]/40">vs</span>
                            <span className="text-cyan-600 dark:text-cyan-400 font-medium">{friendFirstName} {Number(item.friendRating).toFixed(1)}★</span>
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
                    <tr className="text-[11px] font-semibold text-[var(--mv-muted)]">
                      <th className="py-2.5 px-1.5 sm:py-3 sm:px-3 w-8 sm:w-10 text-center">#</th>
                      <th
                        className="py-2.5 px-1.5 sm:py-3 sm:px-3 cursor-pointer hover:text-[var(--mv-text)] transition-colors duration-150"
                        onClick={() => toggleSort("title")}
                      >
                        Title {tableSortKey === "title" ? (tableSortAsc ? "↑" : "↓") : ""}
                      </th>
                      <th
                        className="py-2.5 px-1.5 sm:py-3 sm:px-3 hidden sm:table-cell cursor-pointer hover:text-[var(--mv-text)] transition-colors duration-150"
                        onClick={() => toggleSort("category")}
                      >
                        Format {tableSortKey === "category" ? (tableSortAsc ? "↑" : "↓") : ""}
                      </th>
                      <th className="py-2.5 px-1.5 sm:py-3 sm:px-3 hidden md:table-cell">Match</th>
                      <th className="py-2.5 px-1.5 sm:py-3 sm:px-3 w-10 sm:w-12 text-center"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLedgerItems.map((item, index) => {
                      const titleKey = (item.title || "").toLowerCase().trim();
                      const isInLibrary = userLibraryTitles.has(titleKey) || addedWatchlistIds.has(titleKey);
                      const posterSrc = posterOverrides[titleKey] || item.poster;

                      return (
                        <tr
                          key={`ledger-${item.id || item.title}-${index}`}
                          onClick={() => openMediaDetail(item)}
                          className="hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors duration-150 group"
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
                                <h4 className="line-clamp-1 text-sm font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors duration-150">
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
                            <span className="inline-block px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[11px] tabular-nums">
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
                                title="Add to watchlist"
                                className="h-7 w-7 rounded-md inline-flex items-center justify-center text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-colors duration-150"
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
      )}

      {canShareBlend && (
        <BlendStoryModal
          open={showStoryModal}
          onClose={() => setShowStoryModal(false)}
          matchPct={overallMatchPct}
          userAName={viewerProfile.name || currentUser.name}
          userBName={currentFriend.name}
          userAAvatar={safeViewerAvatar}
          userBAvatar={safeFriendAvatar}
          shareHandle={currentFriend.handle || currentFriend.username || currentFriend.id}
          sharedCount={sharedCount}
          sharedStills={storySharedStills}
          topSharedTitle={topSharedTitle}
          formatLine={formatStatsOnly}
        />
      )}
        </>
      )}
    </div>
  );
}
