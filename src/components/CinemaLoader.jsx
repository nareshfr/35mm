import { useEffect, useState } from "react";
import "./CinemaLoader.css";

const CONTEXT_PHRASES = {
  home: ["Adjusting focus…", "Checking your queue…"],
  library: ["Threading the reels…", "Pulling your archive…"],
  friends: ["Checking the circle…", "Syncing mutuals…"],
  galaxy: ["Mapping constellations…", "Igniting 3D stars…"],
  fusion: ["Calibrating taste vectors…", "Comparing hot takes…"],
  wrap: ["Cutting the reel…", "Developing frames…"],
  profile: ["Developing profile…", "Loading favourites…"],
  default: ["Adjusting focus…", "Threading the reels…"],
};

/**
 * Minimal, unboxed 35mm loader inspired by Claude Code's calm kinetic glyph & shimmer line.
 */
export default function CinemaLoader({
  context = "default",
  fullPage = true,
  label,
  className = "",
}) {
  const [tick, setTick] = useState(0);
  const [prevContext, setPrevContext] = useState(context);

  if (prevContext !== context) {
    setPrevContext(context);
    if (tick !== 0) setTick(0);
  }

  useEffect(() => {
    if (label) return undefined;
    const id = window.setInterval(() => {
      setTick((prev) => prev + 1);
    }, 2200);
    return () => window.clearInterval(id);
  }, [context, label]);

  const phrases = CONTEXT_PHRASES[context] || CONTEXT_PHRASES.default;
  const activePhrase = label || phrases[tick % phrases.length];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={activePhrase}
      className={`flex w-full flex-col items-center justify-center gap-3.5 text-center select-none ${
        fullPage ? "min-h-[55vh] py-12" : "py-10"
      } ${className}`}
    >
      {/* Animated 8-Point 35mm Starburst / Aperture Glyph */}
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span
          aria-hidden="true"
          className="mv-cinema-ring absolute inset-0 rounded-full border border-[#e11d48]/30"
        />
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="mv-cinema-glyph text-[#e11d48]"
        >
          {/* 8-point crisp editorial asterisk / starburst */}
          <path
            d="M12 2.5V21.5M2.5 12H21.5M5.28 5.28L18.72 18.72M18.72 5.28L5.28 18.72"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.1" fill="#e11d48" />
        </svg>
      </div>

      {/* Micro-eyebrow + Shimmering Status Line */}
      <div className="space-y-1">
        <div className="font-space-mono text-[9.5px] font-bold uppercase tracking-[0.22em] text-[#e11d48]/80">
          35MM
        </div>
        <p className="mv-cinema-shimmer text-xs sm:text-[13px] font-semibold tracking-tight">
          {activePhrase}
        </p>
      </div>
    </div>
  );
}
