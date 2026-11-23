import { Sparkles } from "lucide-react";

export default function TasteMatchBar({
  score = 0,
  size = "md",
  showLabel = true,
  affinity = "",
  className = "",
}) {
  const isHigh = score >= 85;
  const isMedium = score >= 70 && score < 85;

  const badgeText = isHigh
    ? "Deep Affinity"
    : isMedium
    ? "Strong Resonance"
    : "Contrasting";

  return (
    <div className={`w-full space-y-1.5 ${className}`}>
      {showLabel && (
        <div className="flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-1.5 text-[var(--mv-text)]">
            <Sparkles className="h-3 w-3 text-[var(--mv-accent-deep)]" />
            <span>Taste Alignment</span>
            {affinity && (
              <span className="hidden font-normal text-[var(--mv-muted)] sm:inline">
                · {affinity}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--mv-muted)]">
              {badgeText}
            </span>
            <span className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-accent-bg)] px-1.5 py-0.5 text-xs font-bold text-[var(--mv-accent-deep)]">
              {score}%
            </span>
          </div>
        </div>
      )}

      {/* Dedicated Taste Match Bar Capsule (MediaVerse Amaranth Palette Shades) */}
      <div
        className={`relative w-full overflow-hidden rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] ${
          size === "sm" ? "h-1.5" : size === "lg" ? "h-3" : "h-2"
        }`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[var(--mv-accent-deep)] via-[var(--mv-accent)] to-[var(--mv-accent-soft)] transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
        />
      </div>
    </div>
  );
}
