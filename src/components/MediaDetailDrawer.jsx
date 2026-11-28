import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Star,
  Heart,
  Play,
  Check,
  Plus,
  Minus,
  Trash2,
  ChevronDown,
  PenLine,
  Bookmark,
  BookOpen,
  Calendar,
} from "lucide-react";
import { getMediaDetails, getSeasonEpisodes } from "../services/mediaDetails";
import { getWatchedByFriends } from "../services/socialService";
import {
  saveLibraryItem,
  removeLibraryItem,
  subscribeLibrary,
  toggleEpisodeWatched,
  markSeasonCompleted,
  getShowProgress,
  normalizeWatchedEpisodesMap,
} from "../services/libraryStore";
import {
  getTodayDateString,
  formatCompletedDate,
  normalizeCompletedDate,
  parseDateParts,
  MONTH_SHORT,
} from "../utils/completionDate";

const STATUS_MENU_OPTIONS = [
  { id: "Currently Watching", label: "Watching", readingLabel: "Reading", icon: Play, readingIcon: BookOpen },
  { id: "Completed", label: "Completed", movieLabel: "Watched", icon: Check },
  { id: "Planned", label: "Planned", icon: Bookmark },
  { id: "Dropped", label: "Dropped", icon: X },
];

function getInitials(name = "") {
  if (!name || typeof name !== "string") return "?";
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function MediaDetailDrawer({ initialMedia, onClose, onToast }) {
  const [details, setDetails] = useState(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [synopsisExpanded, setSynopsisExpanded] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState(() => new Set());

  // Local editable tracking states
  const [currentStatus, setCurrentStatus] = useState("Planned");
  const [currentRating, setCurrentRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [currentUnitProgress, setCurrentUnitProgress] = useState(0);
  const [userNote, setUserNote] = useState("");
  const [isNoteExpanded, setIsNoteExpanded] = useState(false);
  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isInLibrary, setIsInLibrary] = useState(false);
  const [completedAt, setCompletedAt] = useState(null);
  const [completedPrecision, setCompletedPrecision] = useState(null);
  const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);
  const [dateMode, setDateMode] = useState("day");
  const [saveStatusMsg, setSaveStatusMsg] = useState("");

  // Watched by friends state
  const [watchedFriends, setWatchedFriends] = useState([]);
  const [showWatchedPopover, setShowWatchedPopover] = useState(false);

  // TV Seasons & Episodes state
  const [activeSeason, setActiveSeason] = useState(1);
  const [episodes, setEpisodes] = useState(null);
  const [expandedEpisodeId, setExpandedEpisodeId] = useState(null);

  const drawerRef = useRef(null);
  const statusMenuRef = useRef(null);
  const datePopoverRef = useRef(null);
  const seasonContainerRef = useRef(null);
  const initializedMediaKeyRef = useRef(null);
  const [seasonIndicator, setSeasonIndicator] = useState({ left: 0, width: 0, ready: false });

  // Close status popover / date popover when clicking outside
  useEffect(() => {
    if (!isStatusMenuOpen && !isDatePopoverOpen) return undefined;
    const handleClickOutside = (e) => {
      if (isStatusMenuOpen && statusMenuRef.current && !statusMenuRef.current.contains(e.target)) {
        setIsStatusMenuOpen(false);
      }
      if (isDatePopoverOpen && datePopoverRef.current && !datePopoverRef.current.contains(e.target)) {
        setIsDatePopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isStatusMenuOpen, isDatePopoverOpen]);

  // Lock background scroll (documentElement + body) while drawer is open
  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
    };
  }, []);

  useEffect(() => {
    if (!initialMedia) return undefined;
    let active = true;
    const targetIdentity =
      initialMedia.mediaKey || initialMedia.id || initialMedia.tmdbId || initialMedia.title;
    const isNewMedia = initializedMediaKeyRef.current !== targetIdentity;
    if (isNewMedia) {
      initializedMediaKeyRef.current = targetIdentity;
      setEpisodes(null);
    }

    const applyData = (data, resetSeasonToActive = false) => {
      if (!active || !data) return;
      setDetails(data);
      setFailedAvatars(new Set());
      setIsInLibrary(data.inLibrary);
      setCurrentStatus(data.userStatus || "Planned");
      setCurrentRating(data.userRating || 0);
      setIsFavorite(data.isFavorite);
      setUserNote(data.userNote || "");
      setCompletedAt(data.completedAt ?? null);
      setCompletedPrecision(data.completedPrecision ?? null);
      if (data.completedPrecision) {
        setDateMode(data.completedPrecision);
      }
      setIsStatusMenuOpen(false);
      setIsDatePopoverOpen(false);

      const isTv = data.category === "Shows" || data.mediaType === "tv";
      if (resetSeasonToActive) {
        if (isTv) {
          const sp = getShowProgress(data.libraryItem || data);
          setActiveSeason(sp.activeSeason || 1);
          setCurrentUnitProgress(sp.totalWatchedEps);
        } else {
          setActiveSeason(1);
        }
      }

      if (isTv) {
        const sp = getShowProgress(data.libraryItem || data);
        setCurrentUnitProgress(sp.totalWatchedEps);
      } else if (typeof data.libraryItem?.progressCurrent === "number" && data.libraryItem.progressCurrent > 0) {
        setCurrentUnitProgress(data.libraryItem.progressCurrent);
      } else if (data.userProgress) {
        const numMatch = data.userProgress.match(/(\d+)\s*\/\s*(\d+)/);
        const singleMatch = !numMatch && data.userProgress.match(/(?:p\.|Ch\.)\s*(\d+)/i);
        if (numMatch) {
          setCurrentUnitProgress(parseInt(numMatch[1], 10));
        } else if (singleMatch) {
          setCurrentUnitProgress(parseInt(singleMatch[1], 10));
        } else {
          setCurrentUnitProgress(
            data.userProgressPct && data.totalUnits
              ? Math.round((data.userProgressPct / 100) * data.totalUnits)
              : 0
          );
        }
      } else {
        setCurrentUnitProgress(0);
      }
    };

    getMediaDetails(initialMedia).then((data) => applyData(data, isNewMedia));

    const unsubscribe = subscribeLibrary(() => {
      getMediaDetails(initialMedia).then((data) => applyData(data, false));
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [initialMedia]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (showTrailer) {
          setShowTrailer(false);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, showTrailer]);

  // Look up friends who watched/logged the title
  useEffect(() => {
    if (!initialMedia) return undefined;
    let active = true;
    getWatchedByFriends(initialMedia).then((friends) => {
      if (active) {
        setWatchedFriends(friends || []);
      }
    });
    return () => {
      active = false;
    };
  }, [initialMedia]);

  const isShow = details?.category === "Shows" || details?.mediaType === "tv";

  const totalSeasons = useMemo(() => {
    if (!details) return 1;
    if (details.totalSeasons && !isNaN(Number(details.totalSeasons))) {
      return Number(details.totalSeasons);
    }
    if (details.runtime) {
      const match = details.runtime.match(/(\d+)\s*Season/i);
      if (match) return parseInt(match[1], 10);
    }
    return 1;
  }, [details]);

  // Update sliding pill indicator position for active TV season
  useEffect(() => {
    if (!isShow || totalSeasons <= 1) return undefined;
    const updateIndicator = () => {
      const container = seasonContainerRef.current;
      if (!container) return;
      const activeBtn = container.querySelector(`[data-season="${activeSeason}"]`);
      if (activeBtn) {
        setSeasonIndicator({
          left: activeBtn.offsetLeft,
          width: activeBtn.offsetWidth,
          ready: true,
        });
      }
    };

    updateIndicator();
    const raf = requestAnimationFrame(updateIndicator);
    window.addEventListener("resize", updateIndicator);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", updateIndicator);
    };
  }, [activeSeason, totalSeasons, isShow]);

  // Load episodes for active season
  useEffect(() => {
    if (!isShow || !details) return undefined;
    let active = true;

    getSeasonEpisodes(details.tmdbId || details, activeSeason)
      .then((eps) => {
        if (active) {
          setEpisodes(eps || []);
        }
      })
      .catch(() => {
        if (active) {
          setEpisodes([]);
        }
      });

    return () => {
      active = false;
    };
  }, [isShow, details, activeSeason]);

  const loadingEpisodes = isShow && episodes === null;
  const currentEpisodesList = episodes || [];

  const watchedMap = useMemo(
    () =>
      normalizeWatchedEpisodesMap(
        details?.libraryItem?.watchedEpisodes ?? details?.watchedEpisodes,
        details?.libraryItem || details
      ),
    [details]
  );

  const mergedSeasonCounts = useMemo(() => {
    const counts = {
      ...(watchedMap._seasons || {}),
      ...(details?.seasonEpisodeCounts || {}),
    };
    if (currentEpisodesList.length > 0) {
      counts[String(activeSeason)] = currentEpisodesList.length;
    }
    return counts;
  }, [watchedMap, details?.seasonEpisodeCounts, currentEpisodesList.length, activeSeason]);

  const showProgress = useMemo(() => {
    if (!isShow || !details) return null;
    return getShowProgress({
      ...(details.libraryItem || details),
      watchedEpisodes: watchedMap,
      seasonEpisodeCounts: mergedSeasonCounts,
      totalSeasons,
    });
  }, [isShow, details, watchedMap, mergedSeasonCounts, totalSeasons]);

  if (!initialMedia) return null;

  const isReadingCategory = details?.category === "Books" || details?.category === "Manga";
  const isMovie = details?.category === "Movies";

  const isWatchingOrReading =
    currentStatus === "Currently Watching" ||
    currentStatus === "Watching" ||
    currentStatus === "Reading";

  const showProgressStrip =
    isReadingCategory ||
    (isInLibrary &&
      !isMovie &&
      isWatchingOrReading &&
      Boolean(isShow || details?.totalUnits));

  const progressPct =
    isShow && showProgress
      ? showProgress.progressPct
      : details?.totalUnits > 0
      ? Math.min(100, Math.round((currentUnitProgress / details.totalUnits) * 100))
      : currentStatus === "Completed"
      ? 100
      : 0;

  const formatProgressLabel = () => {
    if (!details) return "";
    if (details.category === "Shows" && showProgress) {
      return `S${showProgress.activeSeason} · E${showProgress.watchedInSeason} / ${showProgress.totalInSeason}`;
    }
    if (details.category === "Books") {
      return details.totalUnits > 0
        ? `p. ${currentUnitProgress} / ${details.totalUnits}`
        : `p. ${currentUnitProgress}`;
    }
    if (details.category === "Manga") {
      return details.totalUnits > 0
        ? `Ch. ${currentUnitProgress} / ${details.totalUnits}`
        : `Ch. ${currentUnitProgress}`;
    }
    return `${currentUnitProgress} / ${details.totalUnits} ${details.unitType || ""}`;
  };

  // Sync state update to libraryStore
  const persistChanges = async (overrides = {}) => {
    if (!details) return;

    const nextStatus = overrides.status !== undefined ? overrides.status : currentStatus;
    const nextRating = overrides.rating !== undefined ? overrides.rating : currentRating;
    const nextFav = overrides.favorite !== undefined ? overrides.favorite : isFavorite;
    const nextNote = overrides.note !== undefined ? overrides.note : userNote;
    const nextUnit = overrides.unitProgress !== undefined ? overrides.unitProgress : currentUnitProgress;
    const nextCompletedAt =
      overrides.completedAt !== undefined
        ? overrides.completedAt
        : nextStatus === "Completed"
        ? completedAt !== undefined
          ? completedAt
          : getTodayDateString()
        : null;
    const nextCompletedPrecision =
      overrides.completedPrecision !== undefined
        ? overrides.completedPrecision
        : nextStatus === "Completed" && nextCompletedAt
        ? completedPrecision || "day"
        : null;

    const rawTotal = isReadingCategory
      ? Number(details.totalUnits) || 0
      : details.totalUnits || 10;
    const clampedUnit =
      rawTotal > 0 ? Math.max(0, Math.min(rawTotal, nextUnit)) : Math.max(0, nextUnit);
    const nextPct = isMovie
      ? nextStatus === "Completed"
        ? 100
        : 0
      : rawTotal > 0
      ? Math.min(100, Math.round((clampedUnit / rawTotal) * 100))
      : nextStatus === "Completed"
      ? 100
      : 0;

    let progressStr = null;
    if (!isMovie) {
      if (details.category === "Shows") {
        progressStr = `S1: E${clampedUnit} / ${rawTotal}`;
      } else if (details.category === "Books") {
        progressStr = rawTotal > 0 ? `p. ${clampedUnit} / ${rawTotal}` : `p. ${clampedUnit}`;
      } else if (details.category === "Manga") {
        progressStr = rawTotal > 0 ? `Ch. ${clampedUnit} / ${rawTotal}` : `Ch. ${clampedUnit}`;
      }
    }

    const payload = {
      ...details,
      status: nextStatus,
      rating: nextRating > 0 ? nextRating : details.rating,
      ...(isShow
        ? {
            watchedEpisodes:
              details.libraryItem?.watchedEpisodes ?? details.watchedEpisodes ?? watchedMap,
            totalSeasons,
            seasonEpisodeCounts: mergedSeasonCounts,
          }
        : {
            progress: progressStr,
            progressPct: nextPct,
            progressCurrent: isMovie ? (nextStatus === "Completed" ? 1 : 0) : clampedUnit,
            progressTotal: isMovie ? 1 : rawTotal > 0 ? rawTotal : null,
          }),
      favorite: nextFav,
      note: nextNote,
      review: nextNote,
      completedAt: nextCompletedAt,
      completedPrecision: nextCompletedPrecision,
    };

    const saved = await saveLibraryItem(payload);
    setIsInLibrary(true);
    setSaveStatusMsg("✓ Saved to library");
    setTimeout(() => setSaveStatusMsg(""), 2200);

    return saved;
  };

  const handleStatusChange = async (newStatus) => {
    setCurrentStatus(newStatus);
    let dateOverrides = {};
    if (newStatus === "Completed" && (!isInLibrary || currentStatus !== "Completed")) {
      const todayStr = getTodayDateString();
      setCompletedAt(todayStr);
      setCompletedPrecision("day");
      setDateMode("day");
      dateOverrides = { completedAt: todayStr, completedPrecision: "day" };
    } else if (newStatus !== "Completed") {
      setCompletedAt(null);
      setCompletedPrecision(null);
      setIsDatePopoverOpen(false);
      dateOverrides = { completedAt: null, completedPrecision: null };
    }
    await persistChanges({ status: newStatus, ...dateOverrides });
    onToast?.({
      title: `Set to "${newStatus}"`,
      subtitle: details.title,
    });
  };

  const handleDateCompletedChange = async (rawDate, precision) => {
    if (!rawDate || !precision) {
      setCompletedAt(null);
      setCompletedPrecision(null);
      await persistChanges({
        status: "Completed",
        completedAt: null,
        completedPrecision: null,
      });
      return;
    }

    const normalized = normalizeCompletedDate(rawDate, precision);
    setCompletedAt(normalized.completedAt);
    setCompletedPrecision(normalized.completedPrecision);
    await persistChanges({
      status: "Completed",
      completedAt: normalized.completedAt,
      completedPrecision: normalized.completedPrecision,
    });
  };

  const handleRatingChange = async (ratingVal) => {
    const next = currentRating === ratingVal ? 0 : ratingVal;
    setCurrentRating(next);
    await persistChanges({ rating: next });
    onToast?.({
      title: next > 0 ? `Rated ${next}★` : "Cleared rating",
      subtitle: details.title,
    });
  };

  const handleProgressStep = async (delta) => {
    if (isShow && showProgress && details) {
      const activeObj = showProgress.seasons.find(
        (s) => s.seasonNumber === showProgress.activeSeason
      );
      const watchedSet = new Set(activeObj?.watchedList || []);
      const totalInS = showProgress.totalInSeason || 8;
      let targetSeason = showProgress.activeSeason;
      let targetEp = 1;
      let targetTotal = totalInS;

      if (delta > 0) {
        let found = null;
        for (let e = 1; e <= totalInS; e++) {
          if (!watchedSet.has(e)) {
            found = e;
            break;
          }
        }
        if (found === null) return;
        targetEp = found;
      } else {
        if (activeObj?.watchedList?.length > 0) {
          targetEp = activeObj.watchedList[activeObj.watchedList.length - 1];
        } else {
          const prevStarted = [...showProgress.seasons]
            .reverse()
            .find((s) => s.watchedCount > 0);
          if (!prevStarted) return;
          targetSeason = prevStarted.seasonNumber;
          targetEp = prevStarted.watchedList[prevStarted.watchedList.length - 1];
          targetTotal = prevStarted.totalCount;
        }
      }

      const res = await toggleEpisodeWatched(
        details,
        targetSeason,
        targetEp,
        targetTotal,
        { totalSeasons, seasonEpisodeCounts: mergedSeasonCounts }
      );
      if (res?.item) {
        setIsInLibrary(true);
        setCurrentStatus(res.item.status);
        setCurrentUnitProgress(res.item.progressCurrent || 0);
        setCompletedAt(res.item.completedAt ?? null);
        setCompletedPrecision(res.item.completedPrecision ?? null);
      }
      return;
    }

    const rawTotal = isReadingCategory
      ? Number(details.totalUnits) || 0
      : details.totalUnits || 10;
    const next =
      rawTotal > 0
        ? Math.max(0, Math.min(rawTotal, currentUnitProgress + delta))
        : Math.max(0, currentUnitProgress + delta);
    setCurrentUnitProgress(next);

    const isFinished = rawTotal > 0 && next >= rawTotal;
    const nextStatus = isFinished
      ? "Completed"
      : isReadingCategory
      ? "Currently Reading"
      : "Currently Watching";
    setCurrentStatus(nextStatus);

    await persistChanges({
      unitProgress: next,
      status: nextStatus,
    });
  };

  const handleReadingProgressCommit = async (rawValue) => {
    if (!details) return;
    const parsed = Math.max(0, Math.floor(Number(rawValue) || 0));
    const rawTotal = Number(details.totalUnits) || 0;
    const next = rawTotal > 0 ? Math.min(rawTotal, parsed) : parsed;
    setCurrentUnitProgress(next);

    const isFinished = rawTotal > 0 && next >= rawTotal;
    const nextStatus = isFinished
      ? "Completed"
      : next > 0
      ? "Currently Reading"
      : currentStatus;
    setCurrentStatus(nextStatus);

    await persistChanges({
      unitProgress: next,
      status: nextStatus,
    });
  };

  const handleToggleFavorite = async () => {
    const next = !isFavorite;
    setIsFavorite(next);
    await persistChanges({ favorite: next });
    onToast?.({
      title: next ? "Added to All-Time Favourites" : "Removed from Favourites",
      subtitle: details.title,
    });
  };

  const handleSaveNote = async () => {
    await persistChanges({ note: userNote });
    onToast?.({
      title: "Note updated",
      subtitle: details.title,
    });
  };

  const handleRemove = async () => {
    if (!details?.id) return;
    await removeLibraryItem(details);
    setIsInLibrary(false);
    setCurrentStatus("Planned");
    setCurrentRating(0);
    setCurrentUnitProgress(0);
    setUserNote("");
    setIsNoteExpanded(false);
    onToast?.({
      title: `Removed "${details.title}" from library`,
      subtitle: "Saved progress cleared",
    });
  };

  const totalInActiveSeason =
    currentEpisodesList.length ||
    mergedSeasonCounts[String(activeSeason)] ||
    8;
  const activeWatchedSet = new Set(
    Array.isArray(watchedMap[String(activeSeason)]) ? watchedMap[String(activeSeason)] : []
  );
  const activeWatchedCount =
    currentEpisodesList.length > 0
      ? currentEpisodesList.filter((ep) => activeWatchedSet.has(ep.episodeNumber)).length
      : activeWatchedSet.size;
  const isActiveSeasonCompleted =
    totalInActiveSeason > 0 && activeWatchedCount >= totalInActiveSeason;

  const handleToggleEpisodeWatched = async (ep, e) => {
    e?.stopPropagation();
    if (!details) return;
    const wasWatched = activeWatchedSet.has(ep.episodeNumber);
    const res = await toggleEpisodeWatched(
      details,
      activeSeason,
      ep.episodeNumber,
      totalInActiveSeason,
      { totalSeasons, seasonEpisodeCounts: mergedSeasonCounts }
    );
    if (res?.item) {
      setIsInLibrary(true);
      setCurrentStatus(res.item.status);
      setCurrentUnitProgress(res.item.progressCurrent || 0);
      setCompletedAt(res.item.completedAt ?? null);
      setCompletedPrecision(res.item.completedPrecision ?? null);
    }

    onToast?.({
      title: wasWatched
        ? `Unmarked S${activeSeason} E${ep.episodeNumber}`
        : `Watched S${activeSeason} E${ep.episodeNumber}`,
      subtitle: ep.title,
    });
  };

  const handleToggleSeasonCompleted = async () => {
    if (!details) return;
    const res = await markSeasonCompleted(
      details,
      activeSeason,
      totalInActiveSeason,
      { totalSeasons, seasonEpisodeCounts: mergedSeasonCounts }
    );
    if (res?.item) {
      setIsInLibrary(true);
      setCurrentStatus(res.item.status);
      setCurrentUnitProgress(res.item.progressCurrent || 0);
      setCompletedAt(res.item.completedAt ?? null);
      setCompletedPrecision(res.item.completedPrecision ?? null);
    }

    onToast?.({
      title: res?.seasonCompleted
        ? `Marked Season ${activeSeason} watched`
        : `Cleared Season ${activeSeason}`,
      subtitle: details.title,
    });
  };

  if (!initialMedia) return null;
  if (typeof document === "undefined") return null;

  const todayStr = getTodayDateString();
  const todayParts = parseDateParts(todayStr);
  const activeParts = parseDateParts(completedAt) || todayParts;
  const activeDayValue = completedAt
    ? `${String(activeParts.year).padStart(4, "0")}-${String(activeParts.month).padStart(2, "0")}-${String(activeParts.day).padStart(2, "0")}`
    : todayStr;
  const yearOptions = Array.from(
    { length: todayParts.year - 1970 + 1 },
    (_, i) => todayParts.year - i
  );

  return createPortal(
    <div
      data-media-detail-drawer="true"
      className="fixed inset-0 z-50 flex justify-end overflow-hidden"
      data-lenis-prevent
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Drawer Panel */}
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${details?.title || "Media"} details`}
        data-lenis-prevent
        className="relative z-50 flex h-full max-h-dvh w-full md:max-w-xl flex-col overflow-hidden border-l border-[var(--mv-border)] bg-[var(--mv-card)] shadow-2xl transition-transform animate-in slide-in-from-right duration-300"
      >
        {/* Fixed Top Actions Bar */}
        <div className="shrink-0 flex items-center justify-between bg-[var(--mv-card)]/90 px-4 sm:px-5 py-3 backdrop-blur-md z-30">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
              {details?.category || "Media"}
            </span>
            {isInLibrary && (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--mv-accent-deep)]">
                <Check className="h-3 w-3" />
                <span>In Library</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Favorite toggle */}
            <button
              type="button"
              onClick={handleToggleFavorite}
              aria-label={isFavorite ? "Unfavorite" : "Favorite"}
              className="grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] transition-colors hover:text-rose-500"
            >
              <Heart
                className={`h-4 w-4 ${isFavorite ? "fill-rose-500 text-rose-500" : ""}`}
              />
            </button>

            {/* Close button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] transition-colors hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Container */}
        <div
          data-lenis-prevent
          onWheel={(e) => e.stopPropagation()}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y [webkit-overflow-scrolling:touch]"
        >
          {/* Trailer Player (Aspect-Video in normal flow) OR Hero Backdrop */}
          {showTrailer && details?.trailerId ? (
            <div className="w-full aspect-video bg-black flex flex-col shrink-0">
              <div className="flex items-center justify-between bg-black/90 px-4 py-2 shrink-0">
                <span className="text-xs font-bold text-white truncate">Trailer: {details.title}</span>
                <button
                  type="button"
                  onClick={() => setShowTrailer(false)}
                  className="rounded-full bg-white/20 p-1 text-white hover:bg-white/40"
                  aria-label="Close trailer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="relative w-full flex-1 min-h-0">
                <iframe
                  title={`${details.title} Trailer`}
                  src={details.trailerUrl}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 h-full w-full border-0"
                />
              </div>
            </div>
          ) : (
            <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-black/60 shrink-0">
              <img
                src={details?.backdrop || details?.poster}
                alt={details?.title || "Backdrop"}
                className="h-full w-full object-cover opacity-60"
                onError={(e) => {
                  e.target.src =
                    "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80";
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[var(--mv-card)] via-[var(--mv-card)]/60 to-transparent" />

              {/* Trailer Play Button (Movies & Shows only) */}
              {!isReadingCategory && details?.trailerId && (
                <button
                  type="button"
                  onClick={() => setShowTrailer(true)}
                  className="group absolute inset-0 flex items-center justify-center"
                >
                  <span className="flex items-center gap-2 rounded-full border border-white/20 bg-black/70 px-4 py-2 text-xs font-bold text-white shadow-xl backdrop-blur-md transition-transform group-hover:scale-105">
                    <Play className="h-4 w-4 fill-white text-white" />
                    <span>Watch Trailer</span>
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Content Body */}
          <div className={`relative space-y-4 px-4 pb-14 sm:px-8 ${showTrailer ? "pt-4" : "-mt-14"}`}>
            {/* Main Title Row with Poster Thumbnail */}
            <div className="flex items-end gap-4">
              <img
                src={details?.poster}
                alt={details?.title}
                className="h-28 w-20 shrink-0 rounded-xl border-2 border-[var(--mv-card)] object-cover shadow-xl sm:h-32 sm:w-24"
                onError={(e) => {
                  e.target.src =
                    "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500&auto=format&fit=crop&q=80";
                }}
              />

              <div className="min-w-0 flex-1">
                <h1 className="line-clamp-2 text-xl font-bold tracking-tight text-[var(--mv-text)] sm:text-2xl">
                  {details?.title}
                </h1>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--mv-muted)]">
                  <span>{details?.year}</span>
                  <span>•</span>
                  <span>{details?.runtime}</span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-bold text-amber-400">
                    <Star className="h-3 w-3 fill-amber-400" />
                    {details?.rating}
                  </span>
                  {(parseFloat(details?.rating || 0) >= 5.0 || parseFloat(initialMedia?.rating || 0) >= 5.0) && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#e11d48] bg-[#e11d48]/10 px-2 py-0.5 rounded">
                      Absolute Cinema
                    </span>
                  )}
                </div>

                {/* Genre Pills */}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {details?.genres?.map((g) => (
                    <span
                      key={g}
                      className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mv-text)]"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Watched By Friends Avatar Stack */}
            {watchedFriends.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowWatchedPopover((prev) => !prev)}
                  className="flex items-center gap-2 rounded-xl border border-[var(--mv-border)]/60 bg-[var(--mv-bg)]/60 px-2.5 py-1.5 text-xs text-[var(--mv-muted)] hover:border-[var(--mv-accent)]/40 hover:bg-[var(--mv-accent-bg)]/40 transition-colors cursor-pointer group"
                >
                  <div className="flex -space-x-2 overflow-hidden">
                    {watchedFriends.slice(0, 4).map((f) => (
                      <img
                        key={f.id || f.handle}
                        src={f.avatar}
                        alt={f.name}
                        className="inline-block h-7 w-7 rounded-full border-2 border-[var(--mv-card)] object-cover shadow-xs"
                        onError={(e) => {
                          e.target.src = "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop&q=80";
                        }}
                      />
                    ))}
                    {watchedFriends.length > 4 && (
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-[var(--mv-card)] bg-[var(--mv-accent-bg)] text-[10px] font-bold text-[var(--mv-accent-deep)] shadow-xs">
                        +{watchedFriends.length - 4}
                      </span>
                    )}
                  </div>
                  <span className="font-medium text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                    {watchedFriends.length} {watchedFriends.length === 1 ? "friend watched" : "friends watched"}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 text-[var(--mv-muted)] transition-transform duration-150 ${
                      showWatchedPopover ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* Inline Expandable Popover / List */}
                {showWatchedPopover && (
                  <div className="mt-2 space-y-1 rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-2 shadow-xl backdrop-blur-md animate-in fade-in duration-150">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                      Friends Who Watched
                    </div>
                    {watchedFriends.map((friend) => (
                      <div
                        key={friend.id || friend.handle}
                        onClick={() => {
                          onClose?.();
                          window.dispatchEvent(
                            new CustomEvent("35mm:view-user", { detail: friend })
                          );
                        }}
                        className="flex items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-[var(--mv-accent-bg)] transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={friend.avatar}
                            alt={friend.name}
                            className="h-7 w-7 rounded-full border border-[var(--mv-border)] object-cover shrink-0"
                            onError={(e) => {
                              e.target.src = "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop&q=80";
                            }}
                          />
                          <div className="min-w-0">
                            <span className="block truncate text-xs font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                              {friend.name}
                            </span>
                            <span className="block truncate text-[10px] text-[var(--mv-muted)]">
                              {friend.handle}
                            </span>
                          </div>
                        </div>
                        {friend.rating && (
                          <div className="flex items-center gap-1 font-semibold text-xs text-amber-400 shrink-0 pl-2">
                            <Star className="h-3 w-3 fill-amber-400" />
                            <span className="tabular-nums">{friend.rating}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Editorial Action Bar & Progress Strip */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Left Cluster: Status Trigger Button + Date Completed Chip */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Status Trigger Button (Primary) with Floating Popover */}
                  <div className="relative" ref={statusMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsStatusMenuOpen((v) => !v)}
                    aria-expanded={isStatusMenuOpen}
                    aria-haspopup="true"
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all shadow-xs cursor-pointer ${
                      !isInLibrary
                        ? "border-[var(--mv-accent)]/50 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)]"
                        : "border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-text)] hover:border-[var(--mv-accent)]/40 hover:bg-[var(--mv-accent-bg)]"
                    }`}
                  >
                    {!isInLibrary ? (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add to Library</span>
                      </>
                    ) : currentStatus === "Completed" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                        <span>{isMovie ? "Watched" : "Completed"}</span>
                      </>
                    ) : currentStatus === "Currently Watching" ? (
                      isReadingCategory ? (
                        <>
                          <BookOpen className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                          <span>Reading</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)] text-[var(--mv-accent-deep)]" />
                          <span>Watching</span>
                        </>
                      )
                    ) : currentStatus === "Dropped" ? (
                      <>
                        <X className="h-3.5 w-3.5 text-[var(--mv-muted)]" />
                        <span>Dropped</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                        <span>Planned</span>
                      </>
                    )}
                    <ChevronDown
                      className={`h-3 w-3 text-[var(--mv-muted)] transition-transform duration-150 ${
                        isStatusMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {/* Floating Popover Menu */}
                  {isStatusMenuOpen && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-44 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-1 shadow-xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-100">
                      {STATUS_MENU_OPTIONS.map((opt) => {
                        const isCurrent = isInLibrary && currentStatus === opt.id;
                        const label = isReadingCategory
                          ? (opt.readingLabel || opt.label)
                          : isMovie && opt.movieLabel
                          ? opt.movieLabel
                          : opt.label;
                        const IconComp = (isReadingCategory && opt.readingIcon) || opt.icon;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              handleStatusChange(opt.id);
                              setIsStatusMenuOpen(false);
                            }}
                            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                              isCurrent
                                ? "bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] font-semibold"
                                : "text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)]/60"
                            }`}
                          >
                            <IconComp className="h-3.5 w-3.5 shrink-0 opacity-80" />
                            <span className="flex-1 text-left">{label}</span>
                            {isCurrent && (
                              <Check className="h-3 w-3 text-[var(--mv-accent-deep)] shrink-0" />
                            )}
                          </button>
                        );
                      })}

                      {isInLibrary && (
                        <>
                          <div className="my-1" />
                          <button
                            type="button"
                            onClick={() => {
                              handleRemove();
                              setIsStatusMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Remove from Library</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  </div>

                  {/* Subtle Date Completed Chip & Compact Glass Popover */}
                  {isInLibrary && currentStatus === "Completed" && (
                    <div className="relative" ref={datePopoverRef}>
                      <button
                        type="button"
                        onClick={() => {
                          setDateMode(completedPrecision || "day");
                          setIsDatePopoverOpen((v) => !v);
                        }}
                        aria-expanded={isDatePopoverOpen}
                        aria-haspopup="true"
                        title="Set date completed"
                        className="flex items-center gap-1.5 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--mv-text)] hover:border-[var(--mv-accent)]/40 hover:bg-[var(--mv-accent-bg)] transition-all shadow-xs cursor-pointer"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[var(--mv-accent-deep)] shrink-0" />
                        <span className="tabular-nums whitespace-nowrap">
                          {completedAt
                            ? formatCompletedDate(completedAt, completedPrecision || "day")
                            : "Add date"}
                        </span>
                      </button>

                      {isDatePopoverOpen && (
                        <div className="absolute left-0 top-full mt-1.5 z-40 w-64 rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-3 shadow-2xl backdrop-blur-xl space-y-3 animate-in fade-in zoom-in-95 duration-100">
                          {/* 3-Mode Mini Switcher: Day | Month | Year */}
                          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-1">
                            {[
                              { id: "day", label: "Day" },
                              { id: "month", label: "Month" },
                              { id: "year", label: "Year" },
                            ].map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setDateMode(m.id)}
                                className={`rounded-lg py-1 text-[11px] font-bold transition-all cursor-pointer ${
                                  dateMode === m.id
                                    ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>

                          {/* Precision Control */}
                          {dateMode === "day" && (
                            <input
                              type="date"
                              max={todayStr}
                              value={activeDayValue}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                handleDateCompletedChange(e.target.value, "day");
                              }}
                              className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2.5 py-1.5 text-xs text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)]"
                            />
                          )}

                          {dateMode === "month" && (
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                aria-label="Completion month"
                                value={activeParts.month}
                                onChange={(e) => {
                                  const m = Number(e.target.value);
                                  const y = activeParts.year;
                                  const clampedM =
                                    y === todayParts.year ? Math.min(m, todayParts.month) : m;
                                  const ymStr = `${y}-${String(clampedM).padStart(2, "0")}-01`;
                                  handleDateCompletedChange(ymStr, "month");
                                }}
                                className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-1.5 text-xs text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] cursor-pointer"
                              >
                                {MONTH_SHORT.map((label, idx) => {
                                  const mNum = idx + 1;
                                  const disabled =
                                    activeParts.year === todayParts.year &&
                                    mNum > todayParts.month;
                                  return (
                                    <option key={label} value={mNum} disabled={disabled}>
                                      {label}
                                    </option>
                                  );
                                })}
                              </select>
                              <select
                                aria-label="Completion year"
                                value={activeParts.year}
                                onChange={(e) => {
                                  const y = Number(e.target.value);
                                  const clampedM =
                                    y === todayParts.year
                                      ? Math.min(activeParts.month, todayParts.month)
                                      : activeParts.month;
                                  const ymStr = `${y}-${String(clampedM).padStart(2, "0")}-01`;
                                  handleDateCompletedChange(ymStr, "month");
                                }}
                                className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-1.5 text-xs text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] cursor-pointer tabular-nums"
                              >
                                {yearOptions.map((y) => (
                                  <option key={y} value={y}>
                                    {y}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {dateMode === "year" && (
                            <select
                              aria-label="Completion year"
                              value={activeParts.year}
                              onChange={(e) => {
                                const y = Number(e.target.value);
                                handleDateCompletedChange(`${y}-01-01`, "year");
                              }}
                              className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2.5 py-1.5 text-xs text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] cursor-pointer tabular-nums"
                            >
                              {yearOptions.map((y) => (
                                <option key={y} value={y}>
                                  {y}
                                </option>
                              ))}
                            </select>
                          )}

                          {/* Popover Footer */}
                          <div className="flex items-center justify-between pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleDateCompletedChange(null, null);
                                setIsDatePopoverOpen(false);
                              }}
                              className="text-[11px] font-medium text-[var(--mv-muted)] hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              Clear
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!completedAt) {
                                  const fallbackDate =
                                    dateMode === "year"
                                      ? `${activeParts.year}-01-01`
                                      : dateMode === "month"
                                      ? `${activeParts.year}-${String(activeParts.month).padStart(2, "0")}-01`
                                      : activeDayValue;
                                  handleDateCompletedChange(fallbackDate, dateMode);
                                }
                                setIsDatePopoverOpen(false);
                              }}
                              className="text-[11px] font-semibold text-[var(--mv-accent-deep)] hover:underline cursor-pointer"
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Side: Inline 5-Star Rating Pill + Note Icon Button */}
                <div className="flex items-center gap-1.5">
                  {/* Inline 5-Star Rating Control */}
                  <div
                    className="flex items-center gap-1 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)] px-2.5 py-1.5 shadow-xs transition-colors"
                    onMouseLeave={() => setHoverRating(0)}
                  >
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((starVal) => {
                        const activeVal = hoverRating || currentRating;
                        const isFilled = activeVal >= starVal;
                        return (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() => handleRatingChange(starVal)}
                            onMouseEnter={() => setHoverRating(starVal)}
                            aria-label={currentRating === starVal ? "Clear rating" : `Rate ${starVal} stars`}
                            className="p-0.5 text-amber-400 transition-transform duration-150 hover:scale-125 active:scale-90 cursor-pointer"
                          >
                            <Star
                              className={`h-3.5 w-3.5 transition-colors ${
                                isFilled
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-[var(--mv-border)] hover:text-amber-400/50"
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                    {(hoverRating > 0 || currentRating > 0) && (
                      <span className="font-mono text-[11px] font-bold text-amber-400 tabular-nums min-w-[1.25rem] text-right pl-0.5">
                        {(hoverRating || currentRating).toFixed(1)}
                      </span>
                    )}
                  </div>

                  {/* Note / Journal Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setIsNoteExpanded((v) => !v)}
                    aria-label="Toggle journal note"
                    aria-expanded={isNoteExpanded}
                    className={`relative flex h-8 w-8 items-center justify-center rounded-xl border transition-all shadow-xs cursor-pointer ${
                      isNoteExpanded
                        ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)]"
                        : "border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-muted)] hover:border-[var(--mv-accent)]/40 hover:text-[var(--mv-text)]"
                    }`}
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    {userNote && userNote.trim().length > 0 && (
                      <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--mv-accent)] ring-2 ring-[var(--mv-card)]" />
                    )}
                  </button>
                </div>
              </div>

              {/* Expandable Journal Note */}
              {isNoteExpanded && (
                <div className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)]/60 p-2.5 transition-all">
                  <div className="flex items-center justify-between pb-1.5">
                    <span className="text-[11px] font-medium text-[var(--mv-muted)]">
                      Personal Journal & Notes
                    </span>
                    <div className="flex items-center gap-2">
                      {saveStatusMsg && (
                        <span className="text-[10px] font-semibold text-[var(--mv-accent-deep)] animate-in fade-in">
                          {saveStatusMsg}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleSaveNote}
                        className="rounded-lg border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)] transition-colors shadow-2xs cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={userNote}
                    onChange={(e) => setUserNote(e.target.value)}
                    onBlur={handleSaveNote}
                    placeholder="Log your thoughts, favorite quotes, or viewing context..."
                    className="w-full resize-none bg-transparent text-xs text-[var(--mv-text)] placeholder-[var(--mv-muted)] outline-none focus:ring-0 leading-relaxed"
                  />
                </div>
              )}

              {/* Conditional Progress Strip (Shows, Books, Manga) */}
              {showProgressStrip && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {isReadingCategory ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-[var(--mv-muted)]">
                            {details.category === "Books" ? "Page" : "Ch."}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={details.totalUnits > 0 ? details.totalUnits : undefined}
                            value={currentUnitProgress}
                            onChange={(e) => {
                              const nextVal = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                              setCurrentUnitProgress(
                                details.totalUnits > 0
                                  ? Math.min(details.totalUnits, nextVal)
                                  : nextVal
                              );
                            }}
                            onBlur={(e) => handleReadingProgressCommit(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.currentTarget.blur();
                              }
                            }}
                            aria-label={
                              details.category === "Books"
                                ? "Current page number"
                                : "Current chapter number"
                            }
                            className="h-6 w-16 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 font-mono text-xs font-semibold text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] tabular-nums"
                          />
                          {details.totalUnits > 0 && (
                            <span className="font-mono text-xs text-[var(--mv-muted)] tabular-nums">
                              / {details.totalUnits}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="font-mono text-xs font-semibold text-[var(--mv-text)]">
                          {formatProgressLabel()}
                        </span>
                      )}
                      {details.totalUnits > 0 && (
                        <span className="text-[11px] text-[var(--mv-muted)] tabular-nums">
                          ({progressPct}%)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleProgressStep(-1)}
                        disabled={currentUnitProgress <= 0}
                        aria-label="Decrement progress"
                        className="grid h-6 w-6 place-items-center rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)] disabled:opacity-30 transition-colors cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      {details.category === "Books" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleProgressStep(10)}
                            disabled={details.totalUnits > 0 && currentUnitProgress >= details.totalUnits}
                            aria-label="Add 10 pages"
                            className="flex h-6 items-center gap-1 rounded-lg border border-[var(--mv-accent)]/40 bg-[var(--mv-accent-bg)] px-2 text-xs font-bold text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)] disabled:opacity-30 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>+10p</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProgressStep(25)}
                            disabled={details.totalUnits > 0 && currentUnitProgress >= details.totalUnits}
                            aria-label="Add 25 pages"
                            className="flex h-6 items-center gap-1 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-2 text-xs font-bold text-[var(--mv-text)] hover:border-[var(--mv-accent)]/40 hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] disabled:opacity-30 transition-colors cursor-pointer"
                          >
                            <span>+25p</span>
                          </button>
                        </>
                      ) : details.category === "Manga" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleProgressStep(1)}
                            disabled={details.totalUnits > 0 && currentUnitProgress >= details.totalUnits}
                            aria-label="Add 1 chapter"
                            className="flex h-6 items-center gap-1 rounded-lg border border-[var(--mv-accent)]/40 bg-[var(--mv-accent-bg)] px-2 text-xs font-bold text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)] disabled:opacity-30 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>+1 Ch</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProgressStep(5)}
                            disabled={details.totalUnits > 0 && currentUnitProgress >= details.totalUnits}
                            aria-label="Add 5 chapters"
                            className="flex h-6 items-center gap-1 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-2 text-xs font-bold text-[var(--mv-text)] hover:border-[var(--mv-accent)]/40 hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] disabled:opacity-30 transition-colors cursor-pointer"
                          >
                            <span>+5 Ch</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleProgressStep(1)}
                          disabled={details.totalUnits > 0 && currentUnitProgress >= details.totalUnits}
                          aria-label="Increment progress"
                          className="flex h-6 items-center gap-1 rounded-lg border border-[var(--mv-accent)]/40 bg-[var(--mv-accent-bg)] px-2 text-xs font-bold text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)] disabled:opacity-30 transition-colors shadow-2xs cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>+1 {details.unitType || "Ep"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Hairline 2px progress track */}
                  <div className="h-0.5 w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                    <div
                      className="h-full bg-[var(--mv-accent)] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

          {/* Synopsis */}
          <div className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
              Synopsis
            </h3>
            <p className={`text-xs leading-relaxed text-[var(--mv-text)] sm:text-sm ${
              synopsisExpanded ? "" : "line-clamp-4"
            }`}>
              {details?.synopsis}
            </p>
            {details?.synopsis && details.synopsis.length > 200 && (
              <button
                type="button"
                onClick={() => setSynopsisExpanded(!synopsisExpanded)}
                className="text-[11px] font-bold text-[var(--mv-accent-deep)] hover:underline"
              >
                {synopsisExpanded ? "Show less" : "Read more"}
              </button>
            )}
          </div>

          {/* Seasons & Episodes Section for TV Shows (Immediately below Synopsis) */}
          {isShow && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                  Seasons & Episodes
                </h3>
                <span className="text-[11px] text-[var(--mv-muted)]">
                  {currentEpisodesList.length} Episodes
                </span>
              </div>

              {/* Horizontally scrollable season tabs with sliding spring indicator */}
              {totalSeasons > 1 && (
                <div
                  ref={seasonContainerRef}
                  className="relative flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth p-1 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)]"
                >
                  {/* Sliding pill spring indicator */}
                  <div
                    className={`absolute top-1 bottom-1 rounded-full bg-[var(--mv-accent)] shadow-xs pointer-events-none ${
                      seasonIndicator.ready ? "opacity-100" : "opacity-0"
                    }`}
                    style={{
                      left: 0,
                      transform: `translate3d(${seasonIndicator.left}px, 0, 0)`,
                      width: `${seasonIndicator.width}px`,
                      transition: seasonIndicator.ready
                        ? "transform 320ms cubic-bezier(0.34, 1.35, 0.64, 1), width 320ms cubic-bezier(0.34, 1.35, 0.64, 1)"
                        : "none",
                    }}
                  />

                  {Array.from({ length: totalSeasons }, (_, i) => i + 1).map((sNum) => {
                    const isActive = activeSeason === sNum;
                    const sWatchedLen = Array.isArray(watchedMap[String(sNum)])
                      ? watchedMap[String(sNum)].length
                      : 0;
                    const sTotal =
                      mergedSeasonCounts[String(sNum)] ||
                      (sNum === activeSeason ? currentEpisodesList.length : 0) ||
                      8;
                    const sComplete = sTotal > 0 && sWatchedLen >= sTotal;
                    const sPartial = !sComplete && sWatchedLen > 0;

                    return (
                      <button
                        key={sNum}
                        data-season={sNum}
                        type="button"
                        onClick={() => {
                          setEpisodes(null);
                          setActiveSeason(sNum);
                        }}
                        className={`relative z-10 inline-flex items-center gap-1.5 shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? `text-[var(--mv-active-text)] font-bold ${!seasonIndicator.ready ? "bg-[var(--mv-accent)]" : ""}`
                            : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                        }`}
                      >
                        <span>Season {sNum}</span>
                        {sComplete ? (
                          <Check
                            className={`h-3 w-3 shrink-0 stroke-[2.5] ${
                              isActive ? "text-[var(--mv-active-text)]" : "text-emerald-500"
                            }`}
                          />
                        ) : sPartial ? (
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                              isActive ? "bg-[var(--mv-active-text)]" : "bg-[#e11d48]"
                            }`}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Season Action Header */}
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-xs font-medium text-[var(--mv-muted)] tabular-nums">
                  Season {activeSeason} · {activeWatchedCount} / {totalInActiveSeason} watched
                </span>
                <button
                  type="button"
                  onClick={handleToggleSeasonCompleted}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-all active:scale-95 cursor-pointer ${
                    isActiveSeasonCompleted
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 hover:bg-emerald-500/15"
                      : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-[var(--mv-accent)]/50 hover:text-[var(--mv-accent-deep)]"
                  }`}
                >
                  {isActiveSeasonCompleted ? (
                    <>
                      <Check className="h-3 w-3 stroke-[2.5]" />
                      <span>S{activeSeason} Completed</span>
                    </>
                  ) : (
                    <span>Mark S{activeSeason} Watched</span>
                  )}
                </button>
              </div>

              {/* Episode list */}
              <div className="rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/60 space-y-1 p-1.5 overflow-hidden">
                {loadingEpisodes ? (
                  <div className="p-6 text-center text-xs text-[var(--mv-muted)]">
                    Loading season episodes...
                  </div>
                ) : currentEpisodesList.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--mv-muted)]">
                    No episode data available
                  </div>
                ) : (
                  currentEpisodesList.map((ep) => {
                    const isWatched = activeWatchedSet.has(ep.episodeNumber);
                    const isExpanded = expandedEpisodeId === ep.id;

                    return (
                      <div
                        key={ep.id || ep.episodeNumber}
                        className="p-2.5 transition-colors hover:bg-[var(--mv-accent-bg)]/20"
                      >
                        <div
                          onClick={() => setExpandedEpisodeId(isExpanded ? null : ep.id)}
                          className="flex items-center gap-2.5 cursor-pointer"
                        >
                          <span className="font-mono text-xs font-bold text-[var(--mv-muted)] tabular-nums w-7 shrink-0">
                            E{String(ep.episodeNumber).padStart(2, "0")}
                          </span>

                          {ep.stillUrl && (
                            <img
                              src={ep.stillUrl}
                              alt={ep.title}
                              className="h-10 w-16 rounded-lg object-cover shrink-0 border border-[var(--mv-border)] bg-black/40"
                              onError={(e) => {
                                e.target.style.display = "none";
                              }}
                            />
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[var(--mv-text)]">
                              {ep.title}
                            </p>
                            {ep.runtime && (
                              <p className="text-[10px] text-[var(--mv-muted)]">
                                {ep.runtime}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => handleToggleEpisodeWatched(ep, e)}
                            aria-label={isWatched ? `Mark E${ep.episodeNumber} unwatched` : `Mark E${ep.episodeNumber} watched`}
                            className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border transition-all cursor-pointer ${
                              isWatched
                                ? "border-[var(--mv-accent)]/50 bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)]/20"
                                : "border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-muted)] hover:border-[var(--mv-accent)]/40 hover:text-[var(--mv-accent-deep)]"
                            }`}
                          >
                            <Check className={`h-3.5 w-3.5 ${isWatched ? "stroke-[2.5]" : ""}`} />
                          </button>
                        </div>

                        {/* Expandable Synopsis */}
                        {isExpanded && ep.synopsis && (
                          <div className="mt-1.5 text-[11px] leading-relaxed text-[var(--mv-muted)] pl-9 pt-1 animate-in fade-in duration-150">
                            {ep.synopsis}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Author(s) / Mangaka / Directors */}
          {details?.creators && details.creators.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                {details?.category === "Books"
                  ? "Author(s)"
                  : details?.category === "Manga"
                  ? "Mangaka / Author"
                  : "Director / Creator"}
              </h3>
              <div className="flex flex-wrap gap-2">
                {details.creators.map((name) => (
                  <span
                    key={name}
                    className="rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-3 py-1 text-xs font-semibold text-[var(--mv-text)]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Cast / Key Characters (Movies & Shows only) */}
          {!isReadingCategory && details?.cast && details.cast.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Key Cast & Characters
              </h3>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {details.cast.map((c) => {
                  const avatarSrc = c.avatar;
                  const isFailed = !avatarSrc || failedAvatars.has(avatarSrc);
                  return (
                    <div
                      key={c.name}
                      className="flex items-center gap-2.5 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-2"
                    >
                      {!isFailed ? (
                        <img
                          src={avatarSrc}
                          alt={c.name}
                          loading="lazy"
                          className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[var(--mv-border)]"
                          onError={() => {
                            setFailedAvatars((prev) => new Set(prev).add(avatarSrc));
                          }}
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--mv-border)] bg-[var(--mv-accent-bg)] text-xs font-bold tracking-tight text-[var(--mv-accent-deep)]"
                        >
                          {getInitials(c.name)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[var(--mv-text)]">
                          {c.name}
                        </p>
                        <p className="truncate text-[10px] text-[var(--mv-muted)]">
                          {c.role || "Cast"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        </div>
      </aside>
    </div>,
    document.body
  );
}
