import { useState, useEffect, useRef, useMemo } from "react";
import { Terminal, CornerDownLeft, Plus, Check, AtSign, Loader2 } from "lucide-react";
import { COMMAND_SPECS, parseCommand } from "../services/commandParser";
import { searchMedia } from "../services/mediaSearch";
import { getSocialDirectory, searchUsers, subscribeSocial } from "../services/socialService";
import {
  getLibrary,
  addWatchedItems,
  addWatchlistItems,
  rateItem,
  subscribeLibrary,
} from "../services/libraryStore";
import { openMediaDetail } from "../services/mediaDetails";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import CommandPreviewDropdown from "./CommandPreviewDropdown";

const INITIAL_PREVIEW = {
  mode: "idle", // 'idle' | 'resolving' | 'error' | 'preview'
  command: null,
  error: "",
  rows: [],
};

function SearchResultThumb({ src, alt, category }) {
  const safeSrc = sanitizeImageUrl(src);
  const [failedSrc, setFailedSrc] = useState(null);
  const showImage = Boolean(safeSrc && failedSrc !== safeSrc);

  if (!showImage) {
    return (
      <div className="flex h-11 w-8 shrink-0 flex-col items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br from-[#231018] via-[#120d12] to-[#08080a] p-1 text-center shadow-xs">
        <span className="font-space-mono text-[6px] font-bold uppercase tracking-wider text-[#e11d48]/90">
          {(category || "35MM").slice(0, 5)}
        </span>
        <span className="mt-0.5 line-clamp-2 text-[7px] font-bold leading-tight text-white/85">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      className="h-11 w-8 rounded-lg object-cover shrink-0 shadow-xs border border-[var(--mv-border)]/60"
      onLoad={(e) => {
        const img = e.currentTarget;
        if (!img.naturalWidth || img.naturalWidth <= 10 || img.naturalHeight <= 10) {
          setFailedSrc(safeSrc);
        }
      }}
      onError={() => setFailedSrc(safeSrc)}
    />
  );
}

export default function Searchbar({
  value,
  onChange,
  onToast,
  onSelectUser,
  mobileCompact = false,
  suppressMediaDropdown = false,
  className = "",
}) {
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const [isFocused, setIsFocused] = useState(false);
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [prevMobileCompact, setPrevMobileCompact] = useState(mobileCompact);

  if (prevMobileCompact !== mobileCompact) {
    setPrevMobileCompact(mobileCompact);
    setIsMobileExpanded(Boolean(mobileCompact && value.trim().length > 0));
  }
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [highlightedPersonIndex, setHighlightedPersonIndex] = useState(0);
  const [preview, setPreview] = useState(INITIAL_PREVIEW);
  const [isCommitting, setIsCommitting] = useState(false);

  // People (@) search state
  const [communityUsers, setCommunityUsers] = useState([]);
  const [remotePeopleResults, setRemotePeopleResults] = useState(null);

  useEffect(() => {
    let active = true;
    const loadDir = () => {
      getSocialDirectory().then((dir) => {
        if (active && dir?.all) {
          setCommunityUsers(dir.all);
        }
      });
    };
    loadDir();
    const unsub = subscribeSocial(loadDir);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Normal live search state
  const [liveSearchResults, setLiveSearchResults] = useState([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [libraryItems, setLibraryItems] = useState([]);
  const [libraryIds, setLibraryIds] = useState(new Set());

  // Track items in library for instant local search + "+ Add" vs "✓ In Library"
  useEffect(() => {
    let active = true;
    const syncLibrary = () => {
      getLibrary().then((items) => {
        if (active && Array.isArray(items)) {
          setLibraryItems(items);
          const ids = new Set();
          items.forEach((it) => {
            if (it.id) ids.add(String(it.id));
            if (it.mediaKey) ids.add(String(it.mediaKey));
            if (it.traktId) ids.add(String(it.traktId));
            if (it.title) ids.add(it.title.toLowerCase().trim());
          });
          setLibraryIds(ids);
        }
      });
    };
    syncLibrary();
    const unsubscribe = subscribeLibrary(syncLibrary);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const isCommandMode = value.startsWith("/");
  const isPeopleMode = value.startsWith("@");
  const hasSpace = value.includes(" ");
  const trimmedQuery = value.trim();
  const canLiveSearch =
    !suppressMediaDropdown && !isCommandMode && !isPeopleMode && trimmedQuery.length >= 2;

  // Query Supabase/directory users live when typing in @ mode
  useEffect(() => {
    if (!isPeopleMode) return undefined;
    let active = true;
    const q = value.slice(1).trim();
    const timer = setTimeout(() => {
      searchUsers(q)
        .then((res) => {
          if (active && Array.isArray(res)) {
            setRemotePeopleResults(res);
          }
        })
        .catch(() => {});
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isPeopleMode, value]);

  // Filter people when in @ mode
  const peopleResults = useMemo(() => {
    if (!isPeopleMode) return [];
    const pool = Array.isArray(remotePeopleResults) ? remotePeopleResults : communityUsers;
    const query = value.slice(1).trim().toLowerCase();
    if (!query) return pool;
    return pool.filter((u) => {
      const name = u.name?.toLowerCase() || "";
      const handle = (u.handle || "").toLowerCase().replace(/^@/, "");
      return name.includes(query) || handle.includes(query);
    });
  }, [isPeopleMode, value, communityUsers, remotePeopleResults]);

  const handleSelectUser = (user) => {
    setIsFocused(false);
    onChange("");
    onSelectUser?.(user.id);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("35mm:view-user", { detail: { id: user.id, user } })
      );
    }
    onToast?.({
      title: `Viewing ${user.name}'s Profile`,
      subtitle: `${user.handle?.startsWith("@") ? user.handle : `@${user.handle || ""}`}${
        user.tasteMatch !== null && user.tasteMatch !== undefined
          ? ` • ${user.tasteMatch}% Taste Match`
          : ""
      }`,
    });
  };

  // Instant "In Your Library" matches (0ms latency)
  const inLibraryMatches = useMemo(() => {
    if (!canLiveSearch || libraryItems.length === 0) return [];
    const q = trimmedQuery.toLowerCase();
    return libraryItems
      .filter((item) => {
        const title = (item.title || "").toLowerCase();
        const author = (item.author || "").toLowerCase();
        const genres = Array.isArray(item.genres) ? item.genres.join(" ").toLowerCase() : "";
        return title.includes(q) || author.includes(q) || genres.includes(q);
      })
      .sort((a, b) => {
        const aStarts = (a.title || "").toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = (b.title || "").toLowerCase().startsWith(q) ? 1 : 0;
        return bStarts - aStarts;
      })
      .slice(0, 4);
  }, [canLiveSearch, libraryItems, trimmedQuery]);

  // Debounced live catalog search for non-command searches (180ms + 200ms progressive TMDB streaming)
  const searchReqIdRef = useRef(0);
  useEffect(() => {
    if (!canLiveSearch) return undefined;

    const reqId = ++searchReqIdRef.current;
    const controller = new AbortController();

    const timer = setTimeout(() => {
      setIsSearchingLive(true);
      searchMedia(trimmedQuery, undefined, {
        signal: controller.signal,
        onUpdate: (partial) => {
          if (reqId !== searchReqIdRef.current || controller.signal.aborted) return;
          setLiveSearchResults(Array.isArray(partial) ? partial.slice(0, 8) : []);
        },
      })
        .then((results) => {
          if (reqId !== searchReqIdRef.current || controller.signal.aborted) return;
          setLiveSearchResults(Array.isArray(results) ? results.slice(0, 8) : []);
        })
        .catch(() => {
          if (reqId !== searchReqIdRef.current || controller.signal.aborted) return;
          setLiveSearchResults([]);
        })
        .finally(() => {
          if (reqId === searchReqIdRef.current) setIsSearchingLive(false);
        });
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
      setIsSearchingLive(false);
    };
  }, [trimmedQuery, canLiveSearch]);

  const displayedLiveResults = canLiveSearch ? liveSearchResults : [];

  const handleQuickAdd = async (e, item) => {
    e.stopPropagation();
    await addWatchlistItems([item]);
    setLibraryIds((prev) => {
      const next = new Set(prev);
      if (item.id) next.add(String(item.id));
      if (item.traktId) next.add(String(item.traktId));
      if (item.title) next.add(item.title.toLowerCase().trim());
      return next;
    });
    onToast?.({
      title: `Added "${item.title}" to library`,
      subtitle: "Saved to Watchlist / Planned",
    });
  };

  const handleSelectLiveResult = (item) => {
    openMediaDetail(item);
    setIsFocused(false);
  };

  const autocompleteSpecs = useMemo(() => {
    if (!isCommandMode || hasSpace) return [];
    const prefix = value.toLowerCase();
    return COMMAND_SPECS.filter((spec) => spec.command.startsWith(prefix));
  }, [isCommandMode, hasSpace, value]);

  const dropdownMode = useMemo(() => {
    if (!isCommandMode) return "idle";
    if (preview.mode !== "idle") return preview.mode;
    if (!hasSpace && isFocused) return "autocomplete";
    return "idle";
  }, [isCommandMode, preview.mode, hasSpace, isFocused]);

  // Global "/" Spotlight shortcut when not typing in another field
  useEffect(() => {
    const handleGlobalKeyDown = (event) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const tag = document.activeElement?.tagName;
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        document.activeElement?.isContentEditable;
      if (isEditable) return;

      event.preventDefault();
      if (!value.startsWith("/")) {
        onChange("/");
      }
      setPreview(INITIAL_PREVIEW);
      setIsFocused(true);
      inputRef.current?.focus();
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [value, onChange]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsFocused(false);
        setPreview((prev) => (prev.mode === "idle" ? prev : INITIAL_PREVIEW));
        if (mobileCompact && !value) {
          setIsMobileExpanded(false);
        }
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [mobileCompact, value]);

  const handleInputChange = (nextValue) => {
    setHighlightedIndex(0);
    if (preview.mode !== "idle") {
      setPreview(INITIAL_PREVIEW);
    }
    onChange(nextValue);
  };

  const handleSelectCommand = (spec) => {
    setPreview(INITIAL_PREVIEW);
    setHighlightedIndex(0);
    onChange(`${spec.command} `);
    setIsFocused(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const runCommandPreview = async () => {
    const trimmed = value.trim();
    if (!trimmed.startsWith("/")) return;

    setPreview({
      mode: "resolving",
      command: null,
      error: "",
      rows: [],
    });

    try {
      const parsedResult = await parseCommand(trimmed);
      if (!parsedResult.ok) {
        setPreview({
          mode: "error",
          command: parsedResult.command,
          error: parsedResult.error || "Invalid command.",
          rows: [],
        });
        return;
      }

      const settledLists = await Promise.allSettled(
        parsedResult.items.map((item) => searchMedia(item.title))
      );

      const rows = parsedResult.items.map((parsedItem, idx) => {
        const res = settledLists[idx];
        const candidates =
          res?.status === "fulfilled" && Array.isArray(res.value) ? res.value : [];
        return {
          key: `${idx}-${parsedItem.rawText}`,
          parsed: parsedItem,
          candidates,
          selectedMatch: candidates[0] || null,
        };
      });

      setPreview({
        mode: "preview",
        command: parsedResult.command,
        error: "",
        rows,
      });
    } catch {
      setPreview({
        mode: "error",
        command: null,
        error: "Could not parse command right now. Please try again.",
        rows: [],
      });
    }
  };

  const handleRemoveRow = (rowKey) => {
    setPreview((prev) => ({
      ...prev,
      rows: prev.rows.filter((r) => r.key !== rowKey),
    }));
  };

  const handleSwapSelect = (rowKey, candidate) => {
    setPreview((prev) => ({
      ...prev,
      rows: prev.rows.map((r) =>
        r.key === rowKey ? { ...r, selectedMatch: candidate } : r
      ),
    }));
  };

  const handleCustomSearch = async (rowKey, query) => {
    const results = await searchMedia(query);
    setPreview((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => {
        if (r.key !== rowKey) return r;
        const nextCandidates = Array.isArray(results) ? results : [];
        return {
          ...r,
          candidates: nextCandidates,
          selectedMatch: nextCandidates[0] || r.selectedMatch,
        };
      }),
    }));
  };

  const handleConfirm = async () => {
    const matchedRows = preview.rows.filter((r) => Boolean(r.selectedMatch));
    if (matchedRows.length === 0 || isCommitting) return;

    setIsCommitting(true);
    try {
      const cmd = preview.command;
      const payloadItems = matchedRows.map((row) => ({
        ...row.selectedMatch,
        season: row.parsed.season,
        rating:
          row.parsed.rating !== null
            ? row.parsed.rating
            : row.selectedMatch.rating,
        ratingDisplay: row.parsed.ratingRaw || null,
      }));

      if (cmd === "watched") {
        await addWatchedItems(payloadItems);
        onToast?.({
          title: `Logged ${matchedRows.length} ${matchedRows.length === 1 ? "title" : "titles"} as watched`,
          subtitle: matchedRows.map((r) => r.selectedMatch.title).join(", "),
          actionLabel: "View Library",
        });
      } else if (cmd === "watchlist") {
        await addWatchlistItems(payloadItems);
        onToast?.({
          title: `Added ${matchedRows.length} ${matchedRows.length === 1 ? "title" : "titles"} to watchlist`,
          subtitle: matchedRows.map((r) => r.selectedMatch.title).join(", "),
          actionLabel: "View Library",
        });
      } else if (cmd === "rate") {
        const existingLibrary = await getLibrary();
        const toCreateAndRate = [];

        for (const row of matchedRows) {
          const match = row.selectedMatch;
          const existing = existingLibrary.find(
            (lib) =>
              lib.id === match.id ||
              (match.traktId && lib.traktId === match.traktId) ||
              (match.slug && lib.slug === match.slug) ||
              (lib.title?.toLowerCase() === match.title.toLowerCase() &&
                lib.category === match.category)
          );

          if (existing) {
            await rateItem(existing.id, {
              rating: row.parsed.rating ?? existing.rating,
              ratingDisplay: row.parsed.ratingRaw || existing.ratingDisplay,
              season: row.parsed.season,
            });
          } else {
            toCreateAndRate.push({
              ...match,
              season: row.parsed.season,
              rating: row.parsed.rating ?? match.rating,
              ratingDisplay: row.parsed.ratingRaw || null,
            });
          }
        }

        if (toCreateAndRate.length > 0) {
          await addWatchedItems(toCreateAndRate);
        }

        onToast?.({
          title: `Updated ratings for ${matchedRows.length} ${matchedRows.length === 1 ? "title" : "titles"}`,
          subtitle: matchedRows
            .map((r) =>
              r.parsed.ratingRaw
                ? `${r.selectedMatch.title} (${r.parsed.ratingRaw})`
                : r.selectedMatch.title
            )
            .join(", "),
          actionLabel: "View Library",
        });
      }

      setPreview(INITIAL_PREVIEW);
      onChange("");
    } finally {
      setIsCommitting(false);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (preview.mode !== "idle") {
        setPreview(INITIAL_PREVIEW);
      } else {
        onChange("");
        setIsFocused(false);
        if (mobileCompact) {
          setIsMobileExpanded(false);
        }
        inputRef.current?.blur();
      }
      return;
    }

    if (isPeopleMode && peopleResults.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightedPersonIndex((prev) => (prev + 1) % peopleResults.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightedPersonIndex(
          (prev) => (prev - 1 + peopleResults.length) % peopleResults.length
        );
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const selected = peopleResults[highlightedPersonIndex] || peopleResults[0];
        if (selected) handleSelectUser(selected);
        return;
      }
      return;
    }

    if (!isCommandMode) return;

    if (dropdownMode === "autocomplete" && autocompleteSpecs.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % autocompleteSpecs.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightedIndex(
          (prev) => (prev - 1 + autocompleteSpecs.length) % autocompleteSpecs.length
        );
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        const selected = autocompleteSpecs[highlightedIndex] || autocompleteSpecs[0];
        if (selected) handleSelectCommand(selected);
        return;
      }
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isPeopleMode) {
      const selected = peopleResults[highlightedPersonIndex] || peopleResults[0];
      if (selected) {
        handleSelectUser(selected);
      }
      return;
    }
    if (!isCommandMode) {
      setIsFocused(false);
      inputRef.current?.blur();
      return;
    }

    if (dropdownMode === "autocomplete" && autocompleteSpecs.length > 0) {
      const selected = autocompleteSpecs[highlightedIndex] || autocompleteSpecs[0];
      if (selected) {
        handleSelectCommand(selected);
        return;
      }
    }

    runCommandPreview();
  };

  const isDropdownOpen =
    (isPeopleMode && isFocused) ||
    (!isCommandMode && !isPeopleMode && isFocused && value.trim().length >= 2) ||
    (isCommandMode && dropdownMode !== "idle");

  return (
    <div
      ref={containerRef}
      className={`relative ${
        mobileCompact && !isMobileExpanded ? "w-auto md:w-full" : "w-full"
      } md:max-w-md ${className}`}
    >
      {mobileCompact && !isMobileExpanded && (
        <div className="flex justify-end md:hidden">
          <button
            type="button"
            aria-label="Open search"
            onClick={() => {
              setIsMobileExpanded(true);
              setIsFocused(true);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.09] text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-all active:scale-95"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </button>
        </div>
      )}

      <form
        role="search"
        onSubmit={handleSubmit}
        onBlur={(e) => {
          if (mobileCompact && isMobileExpanded && !e.currentTarget.contains(e.relatedTarget) && !value) {
            setIsMobileExpanded(false);
            setIsFocused(false);
          }
        }}
        className={`${
          mobileCompact && !isMobileExpanded ? "hidden md:flex" : "flex"
        } ${
          mobileCompact && isMobileExpanded ? "animate-in fade-in slide-in-from-right-4 duration-200 md:animate-none" : ""
        } h-9 shadow-none rounded-full bg-black/[0.05] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.09] px-3.5 text-[13px] items-center gap-2 sm:gap-2.5 w-full transition-all focus-within:border-black/20 dark:focus-within:border-white/25 focus-within:ring-0 ${
          isCommandMode || isPeopleMode
            ? "!border-[var(--accent-crimson,var(--mv-accent))] !ring-1 !ring-[var(--mv-accent-bg)]"
            : ""
        }`}
      >
        {isCommandMode ? (
          <Terminal
            className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[var(--accent-crimson,var(--mv-accent-deep))]"
            aria-hidden="true"
          />
        ) : isPeopleMode ? (
          <AtSign
            className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[var(--accent-crimson,var(--mv-accent-deep))]"
            aria-hidden="true"
          />
        ) : (
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
            className="shrink-0 text-[var(--mv-muted)]"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        )}

        <input
          ref={inputRef}
          type="search"
          aria-label={
            isPeopleMode
              ? "Search community members"
              : isCommandMode
              ? "Spotlight command input"
              : "Search, @user, /"
          }
          placeholder="Search, @user, /"
          value={value}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          onChange={(event) => handleInputChange(event.target.value)}
          className="mv-search-input min-w-0 flex-1 border-0 bg-transparent text-[13px] text-[var(--mv-text)] outline-none placeholder:text-[var(--mv-muted)]"
        />

        {isPeopleMode && (
          <span className="hidden shrink-0 items-center rounded-full bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-crimson,var(--mv-accent-deep))] sm:inline-flex">
            PEOPLE
          </span>
        )}

        {isCommandMode && (
          <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-crimson,var(--mv-accent-deep))] sm:inline-flex">
            {hasSpace && preview.mode === "idle" ? (
              <>
                <CornerDownLeft className="h-2.5 w-2.5" />
                <span>Preview</span>
              </>
            ) : (
              <span>CMD</span>
            )}
          </span>
        )}

        {(value || (mobileCompact && isMobileExpanded)) && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setPreview(INITIAL_PREVIEW);
              onChange("");
              if (mobileCompact) {
                setIsMobileExpanded(false);
                setIsFocused(false);
                inputRef.current?.blur();
              } else {
                inputRef.current?.focus();
              }
            }}
            className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-black/5 dark:bg-white/10 text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        )}
      </form>

      <CommandPreviewDropdown
        mode={dropdownMode}
        autocompleteSpecs={autocompleteSpecs}
        highlightedIndex={highlightedIndex}
        onSelectCommand={handleSelectCommand}
        isResolving={preview.mode === "resolving"}
        parseError={preview.error}
        command={preview.command}
        rows={preview.rows}
        isCommitting={isCommitting}
        onRemoveRow={handleRemoveRow}
        onSwapSelect={handleSwapSelect}
        onCustomSearch={handleCustomSearch}
        onCancelPreview={() => {
          setPreview(INITIAL_PREVIEW);
          inputRef.current?.focus();
        }}
        onConfirm={handleConfirm}
      />

      {/* Mobile Backdrop Dim */}
      {isDropdownOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs md:hidden"
          onPointerDown={() => setIsFocused(false)}
        />
      )}

      {/* @ People Search Dropdown */}
      {isPeopleMode && isFocused && (
        <div className="fixed left-3 right-3 top-[60px] z-50 max-h-[65dvh] overflow-y-auto md:absolute md:left-0 md:right-0 md:top-full md:mt-2 md:max-h-80 md:w-full md:max-w-none rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/95 p-2 shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
            <span>Community Members ({peopleResults.length})</span>
            <span>Taste Match</span>
          </div>

          {peopleResults.length > 0 ? (
            <div className="mt-1 space-y-0.5 max-h-80 overflow-y-auto">
              {peopleResults.map((user, idx) => {
                const isHighlighted = idx === highlightedPersonIndex;
                const userHandle = user.handle?.startsWith("@")
                  ? user.handle
                  : `@${user.handle || user.username || user.id}`;
                return (
                  <div
                    key={user.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectUser(user)}
                    onMouseEnter={() => setHighlightedPersonIndex(idx)}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl transition-colors cursor-pointer text-left ${
                      isHighlighted
                        ? "bg-[var(--mv-accent-bg)]/60 text-[var(--mv-text)]"
                        : "hover:bg-[var(--mv-accent-bg)]/40 text-[var(--mv-text)]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={
                          user.avatar ||
                          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80"
                        }
                        alt={user.name}
                        className="h-9 w-9 rounded-full object-cover shrink-0 border border-[var(--mv-border)]/60 shadow-xs"
                        onError={(e) => {
                          e.target.src =
                            "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                        }}
                      />
                      <div className="min-w-0">
                        <h4 className="truncate text-xs font-bold text-[var(--mv-text)]">
                          {user.name}
                        </h4>
                        <p className="truncate text-[10px] text-[var(--mv-muted)]">
                          {userHandle}
                        </p>
                      </div>
                    </div>

                    {user.tasteMatch !== null && user.tasteMatch !== undefined && (
                      <div className="shrink-0 flex items-center gap-1.5">
                        <span className="rounded-full bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-crimson,var(--mv-accent-deep))] border border-[var(--accent-crimson,var(--mv-accent))]/20">
                          {user.tasteMatch}% Match
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 text-center text-xs text-[var(--mv-muted)]">
              No members found matching "{value}". Try @elena, @sophia, or @marcus.
            </div>
          )}
        </div>
      )}

      {/* Normal Live Search Results Dropdown (hidden on Library page to avoid duplicating grid) */}
      {!suppressMediaDropdown &&
        !isCommandMode &&
        !isPeopleMode &&
        isFocused &&
        value.trim().length >= 2 && (
        <div
          data-lenis-prevent
          className="fixed left-3 right-3 top-[60px] z-50 max-h-[65dvh] overflow-y-auto md:absolute md:left-0 md:right-0 md:top-full md:mt-2 md:max-h-[420px] rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/95 p-2 shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Group 1: In Your Library (instant match) */}
          {inLibraryMatches.length > 0 && (
            <div className="mb-1.5">
              <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                <span>In Your Library</span>
                <span className="tabular-nums">{inLibraryMatches.length}</span>
              </div>
              <div className="space-y-0.5">
                {inLibraryMatches.map((item) => {
                  const meta = [item.year, item.category, item.status]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <div
                      key={`lib-${item.id || item.mediaKey || item.title}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectLiveResult(item)}
                      className="flex items-center justify-between gap-3 p-2 rounded-xl transition-colors hover:bg-[var(--mv-accent-bg)]/40 cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <SearchResultThumb
                          src={item.poster || item.poster_url}
                          alt={item.title}
                          category={item.category}
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="truncate text-xs sm:text-sm font-bold text-[var(--mv-text)] leading-snug">
                            {item.title}
                          </h4>
                          <p className="truncate text-[10px] sm:text-[11px] text-[var(--mv-muted)] mt-0.5 tabular-nums">
                            {meta}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-black/10 dark:border-white/15 bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        <Check className="h-3 w-3 text-[#e11d48]" />
                        <span className="hidden sm:inline">In Library</span>
                        <span className="sm:hidden">Saved</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Group 2: Global Matches */}
          <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
            <span>Global Matches</span>
            {isSearchingLive && <Loader2 className="h-3 w-3 animate-spin text-[var(--mv-muted)]" />}
          </div>

          {displayedLiveResults.length > 0 ? (
            <div className="mt-0.5 space-y-0.5">
              {displayedLiveResults.map((item) => {
                const inLibrary =
                  (item.id && libraryIds.has(String(item.id))) ||
                  (item.mediaKey && libraryIds.has(String(item.mediaKey))) ||
                  (item.traktId && libraryIds.has(String(item.traktId))) ||
                  (item.title && libraryIds.has(item.title.toLowerCase().trim()));

                const meta = [
                  item.year,
                  item.category,
                  item.author || item.genres?.slice(0, 2).join(", "),
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <div
                    key={item.id || `${item.category}-${item.title}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectLiveResult(item)}
                    className="flex items-center justify-between gap-3 p-2 rounded-xl transition-colors hover:bg-[var(--mv-accent-bg)]/40 cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <SearchResultThumb
                        src={item.poster || item.poster_url}
                        alt={item.title}
                        category={item.category}
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="truncate text-xs sm:text-sm font-bold text-[var(--mv-text)] leading-snug">
                          {item.title}
                        </h4>
                        <p className="truncate text-[10px] sm:text-[11px] text-[var(--mv-muted)] mt-0.5 tabular-nums">
                          {meta}
                        </p>
                      </div>
                    </div>

                    {/* + Add to Library Button / In Library Status */}
                    <button
                      type="button"
                      onClick={(e) => handleQuickAdd(e, item)}
                      disabled={inLibrary}
                      className={`shrink-0 flex items-center justify-center gap-1.5 h-7 px-2.5 sm:px-3 rounded-full text-xs font-semibold transition-all ${
                        inLibrary
                          ? "border border-black/10 dark:border-white/15 bg-black/[0.04] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-400 cursor-default"
                          : "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 border border-transparent shadow-xs active:scale-95 cursor-pointer"
                      }`}
                    >
                      {inLibrary ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--accent-crimson,var(--mv-accent-deep))]" />
                          <span className="hidden sm:inline">In Library</span>
                          <span className="sm:hidden text-[11px]">Saved</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : !isSearchingLive && inLibraryMatches.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--mv-muted)]">
              No matches found for "{value}". Try a different title or press `/watched`.
            </div>
          ) : !isSearchingLive ? (
            <div className="px-3 py-2 text-xs text-[var(--mv-muted)]">
              No additional global matches found.
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}