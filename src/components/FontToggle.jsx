import { useState, useEffect } from "react";
import { Type } from "lucide-react";

const FONT_MODES = {
  helvetica: {
    label: "Helvetica",
    next: "babygirl",
  },
  babygirl: {
    label: "212 + SF Pro",
    next: "helvetica",
  },
};

export default function FontToggle({ onFontChange, className = "" }) {
  const [font, setFont] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mv-font");
      if (saved === "helvetica" || saved === "babygirl") return saved;
    }
    return "helvetica";
  });

  useEffect(() => {
    let cancelled = false;
    document.documentElement.setAttribute("data-font", font);
    localStorage.setItem("mv-font", font);

    const notify = () => {
      if (!cancelled) onFontChange?.(font);
    };

    if ("fonts" in document) {
      Promise.all([
        document.fonts.load('1em "212 Baby Girl"'),
        document.fonts.load('1em "SF Pro Display"'),
      ])
        .catch(() => {})
        .finally(notify);
    } else {
      notify();
    }

    return () => {
      cancelled = true;
    };
  }, [font, onFontChange]);

  const current = FONT_MODES[font] ?? FONT_MODES.helvetica;
  const nextLabel = FONT_MODES[current.next].label;

  const toggleFont = () => {
    setFont((prev) => (prev === "helvetica" ? "babygirl" : "helvetica"));
  };

  return (
    <button
      type="button"
      onClick={toggleFont}
      aria-label={`Switch font to ${nextLabel}`}
      title={`Test font switcher — click to switch to ${nextLabel}`}
      className={`mv-glass flex h-10 items-center gap-2 rounded-full border
        border-[var(--mv-border)] px-3.5 text-xs font-medium
        text-[var(--mv-text)] transition-all duration-200 hover:scale-105
        active:scale-95 ${className}`}
    >
      <Type className="h-3.5 w-3.5 shrink-0 text-[var(--mv-accent-soft)]" />
      <span className="whitespace-nowrap">{current.label}</span>
    </button>
  );
}
