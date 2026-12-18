import { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Upload, FileText, ChevronRight, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import {
  parseImportCSV,
  deduplicateImport,
  matchNetflixSeasonEpisodes,
} from "../utils/importParser";
import {
  getLibrary,
  addWatchedItems,
  addWatchlistItems,
  saveLibraryItem,
} from "../services/libraryStore";
import { searchMedia } from "../services/mediaSearch";
import { getMediaDetails, getSeasonEpisodes } from "../services/mediaDetails";
import { resolveMediaPoster } from "../services/posterHydration";

// ─── Platform config ─────────────────────────────────────────────────────────
const PLATFORMS = [
  {
    id: "letterboxd",
    label: "Letterboxd",
    hint: "Letterboxd → Settings → Data → Export your data (upload watched.csv, ratings.csv, or watchlist.csv).",
    accept: ".csv",
    color: "bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-800/50 text-orange-700 dark:text-orange-300",
    dot: "bg-orange-400",
  },
  {
    id: "netflix",
    label: "Netflix",
    hint: "Netflix (web) → Account → Profile → Viewing Activity → Download all (NetflixViewingHistory.csv).",
    accept: ".csv",
    color: "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300",
    dot: "bg-red-500",
  },
  {
    id: "prime",
    label: "Prime Video",
    hint: "Amazon → Account → Request Your Data → Prime Video → upload ViewingHistory CSV.",
    accept: ".csv",
    color: "bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/50 text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  {
    id: "others",
    label: "Others",
    hint: "Supports IMDb, Goodreads, MyAnimeList (MAL), Trakt, or any custom CSV with a Title column.",
    accept: ".csv,.txt",
    color: "bg-zinc-100 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700/60 text-zinc-700 dark:text-zinc-300",
    dot: "bg-zinc-400",
  },
];

const CATEGORY_BADGE = {
  Movies: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300",
  Shows: "bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300",
  Books: "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300",
  Manga: "bg-pink-100 dark:bg-pink-900/40 text-pink-700 dark:text-pink-300",
};

const STATUS_BADGE = {
  Completed: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300",
  "In Progress": "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300",
  Planned: "bg-zinc-100 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400",
};

const SOURCE_LABEL = {
  letterboxd: "Letterboxd",
  netflix: "Netflix",
  prime: "Prime Video",
  imdb: "IMDb",
  goodreads: "Goodreads",
  generic: "CSV",
};

const SEARCH_TYPE_MAP = {
  Movies: "movie",
  Shows: "show",
  Books: "book",
  Manga: "manga",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsText(file, "utf-8");
  });
}

async function resolveNetflixShowEntry(item, signal) {
  if (item._episodesResolved) return item;

  const episodes = Array.isArray(item.episodes) ? item.episodes : [];
  const bySeason = new Map();
  episodes.forEach((ep) => {
    const sNum = Math.max(1, parseInt(ep.seasonNumber, 10) || 1);
    if (!bySeason.has(sNum)) bySeason.set(sNum, []);
    bySeason.get(sNum).push(ep);
  });

  let best = null;
  let details = null;

  try {
    const matches = await searchMedia(item.title, "show", { signal });
    if (Array.isArray(matches) && matches.length > 0) {
      const targetNorm = item.title.toLowerCase().trim();
      best =
        matches.find((m) => m.title?.toLowerCase().trim() === targetNorm) || matches[0];
      if (best && !signal?.aborted) {
        details = await getMediaDetails(best, "Shows").catch(() => null);
      }
    }
  } catch {
    // Non-fatal: fall back to sequential episode markers
  }

  const seasonNumbers = Array.from(bySeason.keys()).sort((a, b) => a - b);
  const seasonResults = await Promise.all(
    seasonNumbers.map(async (sNum) => {
      if (signal?.aborted || !(details?.tmdbId || best?.tmdbId || best?.id)) {
        return { sNum, tmdbEpisodes: [] };
      }
      const tmdbIdOrCandidate = details?.tmdbId || best?.tmdbId || best;
      const tmdbEpisodes = await getSeasonEpisodes(tmdbIdOrCandidate, sNum).catch(() => []);
      return { sNum, tmdbEpisodes: Array.isArray(tmdbEpisodes) ? tmdbEpisodes : [] };
    })
  );

  const watchedEpisodes = {
    _seasons: { ...(details?.seasonEpisodeCounts || {}) },
  };

  let totalWatchedEps = 0;
  seasonResults.forEach(({ sNum, tmdbEpisodes }) => {
    const sKey = String(sNum);
    const epRows = bySeason.get(sNum) || [];
    const matchedNums = matchNetflixSeasonEpisodes(epRows, tmdbEpisodes);
    watchedEpisodes[sKey] = matchedNums;
    totalWatchedEps += matchedNums.length;
    if (!watchedEpisodes._seasons[sKey] && tmdbEpisodes.length > 0) {
      watchedEpisodes._seasons[sKey] = tmdbEpisodes.length;
    }
  });

  const sumSeasonCounts = Object.values(watchedEpisodes._seasons).reduce(
    (sum, cnt) => sum + (Number(cnt) || 0),
    0
  );
  const totalSeriesEpisodes =
    Number(details?.totalEpisodes) || sumSeasonCounts || 0;

  const isFullyWatched =
    totalSeriesEpisodes > 0 && totalWatchedEps >= totalSeriesEpisodes;
  const nextStatus = isFullyWatched ? "Completed" : "In Progress";
  const nextCompletedAt = isFullyWatched
    ? item.latestWatchedDate || item.completedAt || null
    : null;

  const seasonEpisodeCounts =
    Object.keys(watchedEpisodes._seasons).length > 0
      ? watchedEpisodes._seasons
      : undefined;

  return {
    ...(best || {}),
    ...item,
    rating: item.rating ?? null,
    tmdbId: details?.tmdbId || best?.tmdbId || item.tmdbId || null,
    year: item.year || details?.year || best?.year || null,
    poster: details?.poster || best?.poster || best?.poster_url || item.poster || "",
    backdrop:
      details?.backdrop || best?.backdrop || best?.poster || item.backdrop || "",
    genres: details?.genres?.length
      ? details.genres
      : Array.isArray(best?.genres)
      ? best.genres
      : [],
    description:
      details?.synopsis || best?.overview || best?.synopsis || item.description || "",
    totalSeasons:
      details?.totalSeasons ||
      best?.totalSeasons ||
      (seasonEpisodeCounts ? Object.keys(seasonEpisodeCounts).length : null) ||
      Math.max(1, ...seasonNumbers),
    totalEpisodes: totalSeriesEpisodes || null,
    seasonEpisodeCounts,
    watchedEpisodes,
    matchedEpisodeCount: totalWatchedEps,
    totalSeriesEpisodes,
    status: nextStatus,
    completedAt: nextCompletedAt,
    completedPrecision: isFullyWatched && nextCompletedAt ? "day" : null,
    _episodesResolved: true,
  };
}

async function enrichImportItem(item, signal) {
  if ((item.source === "netflix" || item.source === "prime") && item.category === "Shows") {
    return resolveNetflixShowEntry(item, signal);
  }

  const base = {
    title: item.title,
    category: item.category,
    status: item.status,
    year: item.year || null,
    rating: item.rating || null,
    completedAt: item.completedAt || null,
    author: item.author || undefined,
  };

  try {
    const searchType = SEARCH_TYPE_MAP[item.category] || undefined;
    const matches = await searchMedia(item.title, searchType, { signal });
    if (Array.isArray(matches) && matches.length > 0) {
      // Prefer exact title + year match when year is provided
      const best =
        (item.year &&
          matches.find(
            (m) =>
              m.year === item.year &&
              m.title?.toLowerCase().trim() === item.title.toLowerCase().trim()
          )) ||
        matches.find((m) => m.title?.toLowerCase().trim() === item.title.toLowerCase().trim()) ||
        matches[0];

      return {
        ...best,
        ...base,
        year: base.year || best.year || null,
        rating: base.rating ?? null,
        poster: best.poster || best.poster_url || "",
        backdrop: best.backdrop || best.poster || "",
        genres: Array.isArray(best.genres) ? best.genres : [],
        description: best.overview || best.synopsis || "",
      };
    }

    const posterRes = await resolveMediaPoster(base);
    if (posterRes?.poster) {
      return {
        ...base,
        poster: posterRes.poster,
        backdrop: posterRes.backdrop || posterRes.poster,
        tmdbId: posterRes.tmdbId || null,
      };
    }
  } catch {
    // Non-fatal: still save item so background hydration can retry later
  }

  return base;
}

async function batchImport(items, onProgress, signal) {
  const BATCH = 3;
  let done = 0;

  for (let i = 0; i < items.length; i += BATCH) {
    if (signal?.aborted) break;
    const chunk = items.slice(i, i + BATCH);

    const enrichedResults = await Promise.allSettled(
      chunk.map((item) => enrichImportItem(item, signal))
    );

    if (signal?.aborted) break;

    const enriched = enrichedResults.map((res, idx) =>
      res.status === "fulfilled" ? res.value : chunk[idx]
    );

    const completedNonShows = enriched.filter(
      (it) => it.status === "Completed" && it.category !== "Shows"
    );
    const planned = enriched.filter((it) => it.status === "Planned");
    const showsOrInProgress = enriched.filter(
      (it) =>
        it.status === "In Progress" ||
        (it.status === "Completed" && it.category === "Shows")
    );

    await Promise.allSettled([
      completedNonShows.length ? addWatchedItems(completedNonShows) : Promise.resolve(),
      planned.length ? addWatchlistItems(planned) : Promise.resolve(),
    ]);

    // Save Shows sequentially so localStorage/cache updates never race each other
    for (const showItem of showsOrInProgress) {
      if (signal?.aborted) break;
      await saveLibraryItem(showItem);
    }

    done += chunk.length;
    onProgress(done, items.length);

    if (i + BATCH < items.length) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function ImportLibraryModal({ isOpen, onClose, initialPlatform = null }) {
  const normalizedInitialPlatform = initialPlatform
    ? PLATFORMS.some((p) => p.id === initialPlatform)
      ? initialPlatform
      : "others"
    : null;
  const [step, setStep] = useState("platform"); // platform | preview | importing | done
  const [selectedPlatform, setSelectedPlatform] = useState(normalizedInitialPlatform);
  const [isDragging, setIsDragging] = useState(false);
  const [parseResult, setParseResult] = useState(null); // { source, unique, duplicates }
  const [parseError, setParseError] = useState("");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [importedCount, setImportedCount] = useState(0);
  const [isMatchingPreview, setIsMatchingPreview] = useState(false);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const previewAbortRef = useRef(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setStep("platform");
    setSelectedPlatform(null);
    setIsDragging(false);
    setParseResult(null);
    setParseError("");
    setProgress({ done: 0, total: 0 });
    setImportedCount(0);
    setIsMatchingPreview(false);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      previewAbortRef.current?.abort();
    };
  }, []);

  const handleClose = () => {
    reset();
    onClose?.();
  };

  const resolveNetflixPreviewShows = useCallback(async (uniqueItems) => {
    const showIndices = uniqueItems
      .map((it, idx) =>
        (it.source === "netflix" || it.source === "prime") && it.category === "Shows" ? idx : -1
      )
      .filter((idx) => idx >= 0);

    if (showIndices.length === 0) return;

    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;
    setIsMatchingPreview(true);

    try {
      const CONCURRENCY = 3;
      for (let i = 0; i < showIndices.length; i += CONCURRENCY) {
        if (controller.signal.aborted) break;
        const batchIndices = showIndices.slice(i, i + CONCURRENCY);
        const settled = await Promise.allSettled(
          batchIndices.map((idx) => resolveNetflixShowEntry(uniqueItems[idx], controller.signal))
        );
        if (controller.signal.aborted) break;

        setParseResult((prev) => {
          if (!prev) return prev;
          const nextUnique = [...prev.unique];
          batchIndices.forEach((idx, j) => {
            if (settled[j]?.status === "fulfilled" && settled[j].value) {
              nextUnique[idx] = settled[j].value;
            }
          });
          return { ...prev, unique: nextUnique };
        });
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsMatchingPreview(false);
      }
    }
  }, []);

  const processFile = useCallback(async (file) => {
    setParseError("");
    previewAbortRef.current?.abort();
    try {
      const text = await readFileText(file);
      const { source, items } = parseImportCSV(text, {
        filename: file.name,
        platform: selectedPlatform,
      });
      if (items.length === 0) {
        setParseError("No valid rows found in this CSV. Check the format and try again.");
        return;
      }
      const existingLibrary = await getLibrary();
      const { unique, duplicates } = deduplicateImport(items, existingLibrary || []);
      setParseResult({ source, unique, duplicates, all: items });
      setStep("preview");
      if ((source === "netflix" || source === "prime") && unique.length > 0) {
        resolveNetflixPreviewShows(unique);
      }
    } catch {
      setParseError("Could not read this file. Make sure it's a valid CSV.");
    }
  }, [resolveNetflixPreviewShows, selectedPlatform]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = "";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleImport = async () => {
    if (!parseResult?.unique?.length) return;
    previewAbortRef.current?.abort();
    setIsMatchingPreview(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setStep("importing");
    setProgress({ done: 0, total: parseResult.unique.length });
    try {
      await batchImport(
        parseResult.unique,
        (done, total) => setProgress({ done, total }),
        controller.signal
      );
      if (!controller.signal.aborted) {
        setImportedCount(parseResult.unique.length);
        setStep("done");
      }
    } catch {
      if (!controller.signal.aborted) {
        setStep("preview");
        setParseError("Import failed partway. Some titles may have been saved — check your library.");
      }
    }
  };

  const platform = PLATFORMS.find((p) => p.id === selectedPlatform);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-end justify-center sm:items-center p-0 sm:p-4"
      aria-modal="true"
      role="dialog"
      aria-label="Import Library"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Modal panel */}
      <div className="relative z-10 flex flex-col w-full max-w-lg max-h-[88dvh] bg-[var(--mv-card)] rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[var(--mv-border)] overflow-hidden">

        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-[var(--mv-border)]">
          <div>
            <h2 className="text-sm font-bold text-[var(--mv-text)] tracking-tight">Import Library</h2>
            <p className="text-[11px] text-[var(--mv-muted)] mt-0.5">
              {step === "platform" && "Choose a platform and drop your CSV"}
              {step === "preview" && parseResult && (
                `${SOURCE_LABEL[parseResult.source]} · ${parseResult.unique.length} new title${parseResult.unique.length !== 1 ? "s" : ""}${parseResult.duplicates.length > 0 ? ` · ${parseResult.duplicates.length} duplicate${parseResult.duplicates.length !== 1 ? "s" : ""} skipped` : ""}`
              )}
              {step === "importing" && `Importing ${progress.done} / ${progress.total}…`}
              {step === "done" && `${importedCount} title${importedCount !== 1 ? "s" : ""} imported`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close import modal"
            className="flex items-center justify-center h-7 w-7 rounded-full hover:bg-[var(--mv-border)] transition-colors text-[var(--mv-muted)] hover:text-[var(--mv-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto" data-lenis-prevent>

          {/* ── Step: Platform Select ── */}
          {step === "platform" && (
            <div className="p-5 space-y-4">
              <p className="text-xs text-[var(--mv-muted)]">Select the platform you exported from, then drop or pick your <code className="font-mono text-[var(--mv-text)]">.csv</code> file.</p>

              <div className="grid grid-cols-2 gap-2">
                {PLATFORMS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlatform(p.id === selectedPlatform ? null : p.id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer ${
                      selectedPlatform === p.id
                        ? "ring-2 ring-[#e11d48] ring-offset-1 ring-offset-[var(--mv-card)] " + p.color
                        : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-[var(--mv-muted)]/60"
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full shrink-0 ${p.dot}`} />
                    {p.label}
                  </button>
                ))}
              </div>

              {selectedPlatform && platform && (
                <p className="text-[11px] text-[var(--mv-muted)] bg-[var(--mv-bg)] border border-[var(--mv-border)] rounded-lg px-3 py-2">
                  <span className="font-semibold text-[var(--mv-text)]">Export path: </span>{platform.hint}
                </p>
              )}

              {/* Drop zone */}
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex flex-col items-center justify-center gap-2.5 h-32 rounded-xl border-2 border-dashed cursor-pointer transition-all ${
                  isDragging
                    ? "border-[#e11d48] bg-[#e11d48]/5"
                    : "border-[var(--mv-border)] hover:border-[var(--mv-muted)]/60 hover:bg-[var(--mv-bg)]"
                }`}
              >
                <Upload className="h-5 w-5 text-[var(--mv-muted)]" />
                <p className="text-xs text-[var(--mv-muted)] text-center">
                  <span className="font-semibold text-[var(--mv-text)]">Drop your CSV here</span><br />
                  or click to browse
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept={platform?.accept || ".csv"}
                onChange={handleFileChange}
                className="hidden"
              />

              {parseError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}
            </div>
          )}

          {/* ── Step: Preview ── */}
          {step === "preview" && parseResult && (
            <div className="p-5 space-y-4">
              {/* Summary pill */}
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--mv-bg)] border border-[var(--mv-border)] font-semibold text-[var(--mv-text)]">
                  <FileText className="h-3 w-3" />
                  {SOURCE_LABEL[parseResult.source]}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                  {parseResult.unique.length} to import
                </span>
                {parseResult.duplicates.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 text-[var(--mv-muted)] font-semibold">
                    {parseResult.duplicates.length} duplicate{parseResult.duplicates.length !== 1 ? "s" : ""} skipped
                  </span>
                )}
              </div>

              {parseError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              <p className="text-[11px] text-[var(--mv-muted)]">
                {parseResult.unique.length > 0
                  ? `Preview — first ${Math.min(8, parseResult.unique.length)} of ${parseResult.unique.length} new titles${isMatchingPreview ? " (matching TMDB episodes…)" : ":"}`
                  : "All titles from this CSV are already in your library."}
              </p>

              <div className="space-y-1">
                {parseResult.unique.slice(0, 8).map((item, i) => {
                  const isNetflixShow =
                    (item.source === "netflix" || item.source === "prime") && item.category === "Shows";
                  const epMatched = item.matchedEpisodeCount ?? item.episodeCount ?? item.episodes?.length ?? 0;
                  const epTotal = item.totalSeriesEpisodes || 0;
                  const netflixBreakdown = isNetflixShow
                    ? item._episodesResolved
                      ? item.status === "Completed" && epTotal > 0
                        ? `${epMatched}/${epTotal} eps → Completed`
                        : `${epMatched} ${epMatched === 1 ? "ep" : "eps"} matched → In Progress`
                      : `${epMatched} ${epMatched === 1 ? "ep" : "eps"} in CSV · Matching…`
                    : null;

                  return (
                    <div
                      key={`${item.title}-${i}`}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[var(--mv-bg)] border border-[var(--mv-border)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--mv-text)] truncate">{item.title}</p>
                        {(netflixBreakdown || item.year || item.rating) && (
                          <p className="text-[11px] text-[var(--mv-muted)] tabular-nums truncate">
                            {netflixBreakdown ||
                              [item.year, item.rating ? `${item.rating}★` : null].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${CATEGORY_BADGE[item.category] || ""}`}>
                          {item.category}
                        </span>
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${STATUS_BADGE[item.status] || ""}`}>
                          {item.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {parseResult.unique.length > 8 && (
                  <p className="text-[11px] text-[var(--mv-muted)] text-center pt-1">
                    + {parseResult.unique.length - 8} more…
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ── Step: Importing ── */}
          {step === "importing" && (
            <div className="flex flex-col items-center justify-center gap-5 p-8 min-h-[200px]">
              <Loader2 className="h-7 w-7 animate-spin text-[#e11d48]" />
              <div className="w-full max-w-xs space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--mv-muted)]">
                  <span>Importing {progress.done} / {progress.total}…</span>
                  <span className="tabular-nums">
                    {progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--mv-border)] overflow-hidden">
                  <div
                    className="h-full bg-[#e11d48] rounded-full transition-all duration-300"
                    style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                  />
                </div>
              </div>
              <p className="text-xs text-[var(--mv-muted)] text-center">Matching posters & syncing with your library…</p>
            </div>
          )}

          {/* ── Step: Done ── */}
          {step === "done" && (
            <div className="flex flex-col items-center justify-center gap-4 p-8 min-h-[200px] text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500" />
              <div>
                <p className="text-sm font-bold text-[var(--mv-text)]">
                  Imported {importedCount} title{importedCount !== 1 ? "s" : ""} ✓
                </p>
                <p className="text-xs text-[var(--mv-muted)] mt-1">
                  Your library shelves and Supabase sync are up to date.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-5 py-3.5 border-t border-[var(--mv-border)] bg-[var(--mv-card)]">
          {step === "preview" ? (
            <button
              type="button"
              onClick={() => { setStep("platform"); setParseError(""); }}
              className="text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-colors cursor-pointer"
            >
              ← Back
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {step !== "done" && step !== "importing" && (
              <button
                type="button"
                onClick={handleClose}
                className="h-8 px-4 rounded-xl text-xs font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-all cursor-pointer"
              >
                Cancel
              </button>
            )}

            {step === "platform" && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-4 rounded-xl text-xs font-semibold bg-[var(--mv-accent)] text-[var(--mv-active-text)] hover:opacity-90 active:scale-95 transition-all shadow-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" />
                Choose file
              </button>
            )}

            {step === "preview" && parseResult && (
              <button
                type="button"
                onClick={handleImport}
                disabled={parseResult.unique.length === 0}
                className="h-8 px-4 rounded-xl text-xs font-semibold bg-[#e11d48] text-white hover:bg-[#be123c] active:scale-95 transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
              >
                Import {parseResult.unique.length} {parseResult.unique.length === 1 ? "Title" : "Titles"}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}

            {step === "done" && (
              <button
                type="button"
                onClick={handleClose}
                className="h-8 px-4 rounded-xl text-xs font-semibold bg-[#e11d48] text-white hover:bg-[#be123c] active:scale-95 transition-all shadow-xs cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
