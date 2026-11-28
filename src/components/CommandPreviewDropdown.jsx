import { useState } from "react";
import {
  Film,
  Tv,
  Star,
  X,
  ArrowLeftRight,
  Search,
  Loader2,
  AlertCircle,
  Check,
  Terminal,
} from "lucide-react";

const COMMAND_LABELS = {
  watched: "Log Watched",
  watchlist: "Add to Watchlist",
  rate: "Rate Titles",
};

function PosterThumb({ poster, title, mediaType }) {
  const [failed, setFailed] = useState(false);

  if (!poster || failed) {
    return (
      <div className="grid h-14 w-10 shrink-0 place-items-center rounded-lg border border-[var(--mv-border)] bg-[var(--mv-accent-bg)]/40 text-[var(--accent-crimson,var(--mv-accent-deep))]">
        {mediaType === "show" ? (
          <Tv className="h-4 w-4" />
        ) : (
          <Film className="h-4 w-4" />
        )}
      </div>
    );
  }

  return (
    <img
      src={poster}
      alt={title}
      onError={() => setFailed(true)}
      className="h-14 w-10 shrink-0 rounded-lg border border-[var(--mv-border)] object-cover bg-black/30"
    />
  );
}


function PreviewItemRow({
  row,
  command,
  onRemove,
  onSwapSelect,
  onCustomSearch,
}) {
  const [isSwapping, setIsSwapping] = useState(false);
  const [swapQuery, setSwapQuery] = useState(row.parsed.title);
  const [isSearchingSwap, setIsSearchingSwap] = useState(false);

  const match = row.selectedMatch;
  const mediaLabel = match
    ? match.mediaType === "show"
      ? "Show"
      : "Movie"
    : "Unmatched";

  const handleSwapSubmit = async (e) => {
    e.preventDefault();
    if (!swapQuery.trim()) return;
    setIsSearchingSwap(true);
    try {
      await onCustomSearch(row.key, swapQuery.trim());
    } finally {
      setIsSearchingSwap(false);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)]/75 p-2.5 transition-colors">
      <div className="flex items-center gap-3">
        <PosterThumb
          poster={match?.poster}
          title={match?.title || row.parsed.title}
          mediaType={match?.mediaType}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-bold text-[var(--mv-text)] sm:text-sm">
              {match ? match.title : row.parsed.title}
            </span>
            {match?.year && (
              <span className="text-[11px] font-medium text-[var(--mv-muted)]">
                ({match.year})
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
            <span
              className={`rounded-md px-1.5 py-0.5 font-bold ${
                match
                  ? "bg-[var(--mv-accent-bg)] text-[var(--accent-crimson,var(--mv-accent-deep))]"
                  : "bg-amber-500/15 text-amber-500 dark:text-amber-400"
              }`}
            >
              {mediaLabel}
            </span>

            {row.parsed.seasonLabel && (
              <span className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/60 px-1.5 py-0.5 font-semibold text-[var(--mv-text)]">
                {row.parsed.seasonLabel}
              </span>
            )}

            {row.parsed.ratingRaw && (
              <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 font-bold text-amber-500 dark:text-amber-400">
                <Star className="h-2.5 w-2.5 fill-amber-400" />
                {row.parsed.ratingRaw}
              </span>
            )}

            {command === "rate" && !row.parsed.ratingRaw && (
              <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-500 dark:text-amber-400">
                Missing rating
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setIsSwapping((prev) => !prev)}
            title="Swap mismatched title"
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
              isSwapping
                ? "border-[var(--accent-crimson,var(--mv-accent))] bg-[var(--mv-accent-bg)] text-[var(--accent-crimson,var(--mv-accent-deep))]"
                : "border-[var(--mv-border)] text-[var(--mv-muted)] hover:border-[var(--accent-crimson,var(--mv-accent))] hover:text-[var(--mv-text)]"
            }`}
          >
            <ArrowLeftRight className="h-3 w-3" />
            <span className="hidden sm:inline">Swap</span>
          </button>

          <button
            type="button"
            onClick={() => onRemove(row.key)}
            aria-label={`Remove ${match?.title || row.parsed.title}`}
            title="Remove item"
            className="grid h-7 w-7 place-items-center rounded-lg border border-transparent text-[var(--mv-muted)] transition-colors hover:border-[var(--accent-crimson,#8E1632)]/30 hover:bg-[var(--accent-crimson,#8E1632)]/10 hover:text-[var(--accent-crimson,#8E1632)] dark:hover:text-[var(--mv-accent-deep)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {isSwapping && (
        <div className="mt-2.5 space-y-2 border-t border-[var(--mv-border)] pt-2.5">
          <form onSubmit={handleSwapSubmit} className="flex items-center gap-1.5">
            <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)]/70 px-2.5 py-1">
              <Search className="h-3 w-3 shrink-0 text-[var(--mv-muted)]" />
              <input
                type="text"
                value={swapQuery}
                onChange={(e) => setSwapQuery(e.target.value)}
                placeholder="Search exact title..."
                className="min-w-0 flex-1 bg-transparent text-xs text-[var(--mv-text)] outline-none placeholder:text-[var(--mv-muted)]"
              />
            </div>
            <button
              type="submit"
              disabled={isSearchingSwap}
              className="rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 px-2.5 py-1 text-[11px] font-bold active:scale-95 transition-all"
            >
              {isSearchingSwap ? "..." : "Find"}
            </button>
          </form>

          {row.candidates.length > 0 ? (
            <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
              {row.candidates.map((candidate) => {
                const isSelected = match?.id === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => {
                      onSwapSelect(row.key, candidate);
                      setIsSwapping(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? "bg-[var(--mv-accent-bg)] text-[var(--mv-text)]"
                        : "text-[var(--mv-muted)] hover:bg-[var(--mv-border)]/40 hover:text-[var(--mv-text)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-semibold text-[var(--mv-text)]">
                        {candidate.title}
                      </span>
                      {candidate.year && (
                        <span className="shrink-0 text-[10px] text-[var(--mv-muted)]">
                          {candidate.year}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded bg-[var(--mv-card)] px-1.5 py-0.5 text-[10px] font-semibold">
                        {candidate.mediaType === "show" ? "Show" : "Movie"}
                      </span>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-[var(--accent-crimson,var(--mv-accent-deep))]" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--mv-muted)]">
              No candidates found. Try a different title above.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function CommandPreviewDropdown({
  mode,
  autocompleteSpecs,
  highlightedIndex,
  onSelectCommand,
  isResolving,
  parseError,
  command,
  rows,
  isCommitting,
  onRemoveRow,
  onSwapSelect,
  onCustomSearch,
  onCancelPreview,
  onConfirm,
}) {
  if (mode === "idle") return null;

  const matchedCount = rows.filter((r) => Boolean(r.selectedMatch)).length;

  return (
    <div
      role="region"
      aria-label="Spotlight command panel"
      className="mv-glass fixed left-3 right-3 top-[60px] z-50 max-h-[65dvh] overflow-y-auto md:absolute md:left-0 md:right-0 md:top-[calc(100%+0.5rem)] md:max-h-none md:overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/95 shadow-2xl backdrop-blur-2xl"
    >
      {mode === "autocomplete" && (
        <div className="p-2">
          <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
            <span className="inline-flex items-center gap-1 text-[var(--accent-crimson,var(--mv-accent-deep))]">
              <Terminal className="h-3 w-3" />
              35mm Commands
            </span>
            <span>Tab or Enter to select</span>
          </div>

          {autocompleteSpecs.length > 0 ? (
            <div className="space-y-1">
              {autocompleteSpecs.map((spec, idx) => {
                const isActive = idx === highlightedIndex;
                return (
                  <button
                    key={spec.name}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectCommand(spec);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                      isActive
                        ? "bg-[var(--mv-accent-bg)] text-[var(--mv-text)]"
                        : "hover:bg-[var(--mv-border)]/35 text-[var(--mv-text)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-bold text-[var(--accent-crimson,var(--mv-accent-deep))]">
                        {spec.syntax}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--mv-muted)]">
                        {spec.description}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)]/60 px-2 py-0.5 text-[10px] font-semibold text-[var(--mv-muted)]">
                      {spec.command}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="px-3 py-3 text-xs text-[var(--mv-muted)]">
              No matching command. Try{" "}
              <span className="font-mono text-[var(--mv-text)]">/watched</span>,{" "}
              <span className="font-mono text-[var(--mv-text)]">/watchlist</span>, or{" "}
              <span className="font-mono text-[var(--mv-text)]">/rate</span>.
            </div>
          )}
        </div>
      )}

      {mode === "resolving" && (
        <div className="flex items-center gap-2.5 px-4 py-5 text-xs text-[var(--mv-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-crimson,var(--mv-accent-deep))]" />
          <span>Parsing command and matching titles...</span>
        </div>
      )}

      {mode === "error" && (
        <div className="flex items-start gap-2.5 px-4 py-3.5 text-xs">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold text-[var(--mv-text)]">{parseError}</p>
            <p className="text-[11px] text-[var(--mv-muted)]">
              Example:{" "}
              <span className="font-mono text-[var(--accent-crimson,var(--mv-accent-deep))]">
                /watched Dune 2 9/10, Severance S1 10/10
              </span>
            </p>
          </div>
        </div>
      )}

      {mode === "preview" && (
        <div className="p-3">
          <div className="mb-2.5 flex items-center justify-between border-b border-[var(--mv-border)] pb-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-crimson,var(--mv-accent-deep))]">
                {COMMAND_LABELS[command] || command}
              </span>
              <span className="text-[11px] text-[var(--mv-muted)]">
                {rows.length} {rows.length === 1 ? "item" : "items"} parsed
              </span>
            </div>

            <button
              type="button"
              onClick={onCancelPreview}
              className="text-[11px] font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
            >
              Edit command
            </button>
          </div>

          {rows.length > 0 ? (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {rows.map((row) => (
                <PreviewItemRow
                  key={row.key}
                  row={row}
                  command={command}
                  onRemove={onRemoveRow}
                  onSwapSelect={onSwapSelect}
                  onCustomSearch={onCustomSearch}
                />
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-[var(--mv-muted)]">
              All items were removed. Edit your command or press Esc to close.
            </p>
          )}

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--mv-border)] pt-2.5">
            <span className="text-[11px] text-[var(--mv-muted)]">
              {isResolving
                ? "Updating matches..."
                : matchedCount < rows.length
                  ? "Swap or remove unmatched titles before confirming."
                  : "Review matches, then confirm to save."}
            </span>

            <button
              type="button"
              disabled={isCommitting || matchedCount === 0}
              onClick={onConfirm}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 px-4 py-2 text-xs font-bold shadow-sm transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isCommitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5 text-[var(--accent-crimson,var(--mv-accent-deep))]" />
              )}
              <span>Confirm &amp; Add ({matchedCount})</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

