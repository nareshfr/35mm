import { useEffect, useState } from "react";
import "./ThoughtLine.css";

const WITTY_VERBS = [
  "Rewinding the reels…",
  "Digging the archive…",
  "Judging your taste…",
  "Consulting Scorsese…",
  "Scanning for peak…",
  "Splicing frames…",
];

/**
 * Ultra-compact single-line Claude-style cinema spinner for CinemaSprite.
 * Cycles witty 35mm status verbs while working and vanishes the instant output arrives.
 */
export default function ThoughtLine({ active = false, seed = 0 }) {
  const [tick, setTick] = useState(0);
  const [prevKey, setPrevKey] = useState(`${active}-${seed}`);

  const currentKey = `${active}-${seed}`;
  if (prevKey !== currentKey) {
    setPrevKey(currentKey);
    if (tick !== 0) setTick(0);
  }

  useEffect(() => {
    if (!active) return undefined;
    const id = window.setInterval(() => {
      setTick((prev) => prev + 1);
    }, 1450);
    return () => window.clearInterval(id);
  }, [active, seed]);

  if (!active) return null;

  const verb = WITTY_VERBS[(Math.abs(Number(seed) || 0) + tick) % WITTY_VERBS.length];

  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2 py-0.5 text-xs">
      <span
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#e11d48]/25 border-t-[#e11d48] animate-spin"
      />
      <span className="mv-thought-shimmer truncate font-semibold">{verb}</span>
    </div>
  );
}
