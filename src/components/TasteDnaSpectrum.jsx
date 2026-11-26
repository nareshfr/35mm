import { useState, useMemo } from "react";
import { ArrowRight } from "lucide-react";
import GalaxyIcon from "./GalaxyIcon";

/**
 * Cohesive 35mm rose/crimson + monochrome ink tonal steps (strictly zero rainbow hues).
 */
const TIER_CLASSES = [
  "bg-[#e11d48]",
  "bg-[#fb7185] dark:bg-[#e11d48]/55",
  "bg-[#e11d48]/28",
  "bg-zinc-900/25 dark:bg-white/25",
  "bg-zinc-900/15 dark:bg-white/15",
  "bg-zinc-900/10 dark:bg-white/10",
];
const OTHER_TIER_CLASS = "bg-zinc-900/[0.06] dark:bg-white/[0.08]";

export default function TasteDnaSpectrum({
  chordData,
  onExplore,
  onSelectGenre,
  canFilterGalaxy = true,
}) {
  const [hoveredGenre, setHoveredGenre] = useState(null);

  const { ledgerRows, spectrumSegments, maxCount } = useMemo(() => {
    const rawStats = Array.isArray(chordData?.genreStats) ? chordData.genreStats : [];
    const primary = rawStats.filter((g) => g.genre && g.genre !== "Other");
    const top6 = primary.slice(0, 6);

    if (top6.length === 0) {
      return { ledgerRows: [], spectrumSegments: [], maxCount: 1 };
    }

    const extraStats = [
      ...primary.slice(6),
      ...rawStats.filter((g) => g.genre === "Other"),
    ];
    const otherWeight = extraStats.reduce(
      (sum, g) => sum + (g.appearances || g.titlesCount || 0),
      0
    );
    const otherTitles = extraStats.reduce((sum, g) => sum + (g.titlesCount || 0), 0);

    const topWeightSum = top6.reduce(
      (sum, g) => sum + (g.appearances || g.titlesCount || 0),
      0
    );
    const grandTotal = topWeightSum + otherWeight || 1;
    const peakCount = Math.max(...top6.map((g) => g.titlesCount || 0), 1);

    const rows = top6.map((item, idx) => {
      const weight = item.appearances || item.titlesCount || 0;
      const sharePct = Math.max(1, Math.round((weight / grandTotal) * 100));
      return {
        genre: item.genre,
        rank: String(idx + 1).padStart(2, "0"),
        titlesCount: item.titlesCount || 0,
        sharePct,
        spectrumPct: (weight / grandTotal) * 100,
        barPct: Math.max(8, Math.round(((item.titlesCount || 0) / peakCount) * 100)),
        tierClass: TIER_CLASSES[idx] || TIER_CLASSES[TIER_CLASSES.length - 1],
      };
    });

    const segments = [...rows];
    if (otherWeight > 0) {
      segments.push({
        genre: "Other",
        titlesCount: otherTitles,
        sharePct: Math.max(1, Math.round((otherWeight / grandTotal) * 100)),
        spectrumPct: (otherWeight / grandTotal) * 100,
        tierClass: OTHER_TIER_CLASS,
      });
    }

    return { ledgerRows: rows, spectrumSegments: segments, maxCount: peakCount };
  }, [chordData]);

  if (ledgerRows.length === 0) {
    return (
      <div className="flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] bg-[var(--mv-bg)]/40 p-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e11d48]/10 text-[#e11d48]">
          <GalaxyIcon className="h-5 w-5" />
        </div>
        <h4 className="mt-3.5 text-sm font-bold text-[var(--mv-text)]">
          Not Enough Taste Data Yet
        </h4>
        <p className="mt-1 max-w-xs text-xs text-[var(--mv-muted)]">
          Log at least 2 titles across genres in your Library to map your Taste DNA spectrum.
        </p>
        {onExplore && (
          <button
            type="button"
            onClick={onExplore}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--mv-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--mv-active-text)] shadow-xs hover:opacity-90 transition-all cursor-pointer"
          >
            <span>Explore Library</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 pt-1">
      {/* Top — Proportional 35mm Spectrum Strip */}
      <div className="space-y-2">
        <div
          className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-black/[0.04] dark:bg-white/[0.05]"
          role="img"
          aria-label="Proportional genre distribution strip"
        >
          {spectrumSegments.map((seg) => {
            const isDimmed = hoveredGenre && hoveredGenre !== seg.genre;
            const isClickable = canFilterGalaxy && seg.genre !== "Other";
            return (
              <button
                key={seg.genre}
                type="button"
                disabled={!isClickable}
                onMouseEnter={() => setHoveredGenre(seg.genre)}
                onMouseLeave={() => setHoveredGenre(null)}
                onClick={() => isClickable && onSelectGenre?.(seg.genre)}
                style={{ width: `${seg.spectrumPct}%` }}
                title={`${seg.genre} · ${seg.titlesCount} titles (${seg.sharePct}%)`}
                className={`h-full transition-opacity duration-150 ${seg.tierClass} ${
                  isClickable ? "cursor-pointer" : "cursor-default"
                } ${isDimmed ? "opacity-35" : "opacity-100"}`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          <span>Top {ledgerRows.length} signature genres</span>
          {canFilterGalaxy && <span>Click any row to filter 3D Galaxy</span>}
        </div>
      </div>

      {/* Below — Ranked Genre Ledger (Top 6) */}
      <div
        className="divide-y divide-black/[0.06] dark:divide-white/[0.08]"
        data-max-count={maxCount}
      >
        {ledgerRows.map((item) => {
          const isHighlighted = hoveredGenre === item.genre;
          const isDimmed = hoveredGenre && hoveredGenre !== item.genre;

          const rowContent = (
            <>
              {/* Left: Rank + Dot + Genre Name */}
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums opacity-45 text-zinc-900 dark:text-zinc-100">
                  {item.rank}
                </span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${item.tierClass}`} />
                <span
                  className={`truncate text-sm font-medium text-zinc-900 dark:text-zinc-100 ${
                    canFilterGalaxy ? "group-hover:text-[#e11d48] transition-colors" : ""
                  }`}
                >
                  {item.genre}
                </span>
              </div>

              {/* Right: Inline Proportional Bar + Count + Percentage */}
              <div className="flex shrink-0 items-center gap-3">
                <div className="h-1 w-16 sm:w-24 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${item.tierClass}`}
                    style={{ width: `${item.barPct}%` }}
                  />
                </div>
                <span className="w-6 text-right text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {item.titlesCount}
                </span>
                <span className="w-9 text-right text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {item.sharePct}%
                </span>
              </div>
            </>
          );

          const sharedRowClass = `group flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-all duration-150 ${
            canFilterGalaxy ? "cursor-pointer" : "cursor-default"
          } ${
            isHighlighted
              ? "bg-black/[0.04] dark:bg-white/[0.06]"
              : "hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
          } ${isDimmed ? "opacity-55" : "opacity-100"}`;

          if (!canFilterGalaxy) {
            return (
              <div
                key={item.genre}
                onMouseEnter={() => setHoveredGenre(item.genre)}
                onMouseLeave={() => setHoveredGenre(null)}
                className={sharedRowClass}
              >
                {rowContent}
              </div>
            );
          }

          return (
            <button
              key={item.genre}
              type="button"
              onClick={() => onSelectGenre?.(item.genre)}
              onMouseEnter={() => setHoveredGenre(item.genre)}
              onMouseLeave={() => setHoveredGenre(null)}
              title={`Filter ${item.genre} in 3D Taste Galaxy`}
              className={sharedRowClass}
            >
              {rowContent}
            </button>
          );
        })}
      </div>
    </div>
  );
}
