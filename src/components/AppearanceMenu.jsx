import { useState, useEffect, useRef } from "react";
import { Sun, Moon, Type, SlidersHorizontal, Check, LogOut, LayoutList, LayoutGrid } from "lucide-react";

const FONT_OPTIONS = [
  { id: "helvetica", label: "Helvetica Neue" },
  { id: "babygirl", label: "212 + SF Pro" },
];

export default function AppearanceMenu({
  onFontChange,
  onLogout,
  className = "",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  // Library layout state
  const [libraryLayout, setLibraryLayout] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("35mm_library_layout") || "shelves";
    }
    return "shelves";
  });

  useEffect(() => {
    const handleLayoutSync = () => {
      setLibraryLayout(localStorage.getItem("35mm_library_layout") || "shelves");
    };
    window.addEventListener("35mm_layout_change", handleLayoutSync);
    window.addEventListener("storage", handleLayoutSync);
    return () => {
      window.removeEventListener("35mm_layout_change", handleLayoutSync);
      window.removeEventListener("storage", handleLayoutSync);
    };
  }, []);

  const handleLayoutChange = (mode) => {
    setLibraryLayout(mode);
    localStorage.setItem("35mm_library_layout", mode);
    window.dispatchEvent(new Event("35mm_layout_change"));
  };

  // Theme state
  const [theme, setTheme] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mv-theme");
      if (saved) return saved;
      return window.matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark";
    }
    return "dark";
  });

  // Font state
  const [font, setFont] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mv-font");
      if (saved === "helvetica" || saved === "babygirl") return saved;
    }
    return "helvetica";
  });

  // Apply theme
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("mv-theme", theme);
  }, [theme]);

  // Sync when theme is changed externally (e.g. CinemaSprite voice/text command or Profile modal)
  useEffect(() => {
    const handleExternalTheme = (e) => {
      const next = e?.detail;
      if (next === "dark" || next === "light") {
        setTheme(next);
      }
    };
    window.addEventListener("mv-theme-changed", handleExternalTheme);
    return () => window.removeEventListener("mv-theme-changed", handleExternalTheme);
  }, []);

  // Apply font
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

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const isDark = theme === "dark";

  return (
    <div ref={menuRef} className={`relative ${className}`}>
      {/* Unified Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Appearance settings"
        aria-expanded={isOpen}
        title="Appearance & Typography settings"
        className={`mv-glass flex h-10 items-center gap-2 rounded-full border border-[var(--mv-border)] px-3 text-xs font-semibold text-[var(--mv-text)] shadow-xs transition-all duration-200 hover:scale-105 active:scale-95 ${
          isOpen ? "border-[var(--mv-accent)] bg-[var(--mv-accent-bg)]" : ""
        }`}
      >
        {isDark ? (
          <Sun className="h-4 w-4 text-[var(--mv-accent-soft)]" />
        ) : (
          <Moon className="h-4 w-4 text-[var(--mv-accent-deep)]" />
        )}
        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--mv-muted)]" />
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div className="mv-glass absolute right-0 top-12 z-50 w-64 space-y-4 rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-4 shadow-2xl backdrop-blur-2xl">
          <div className="pb-1">
            <h4 className="text-xs font-bold text-[var(--mv-text)]">
              Appearance & Styles
            </h4>
            <p className="text-[10px] text-[var(--mv-muted)]">
              Customize theme mode and typography.
            </p>
          </div>

          {/* 1. Theme Mode Switch */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--mv-muted)]">
              Theme Mode
            </label>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-1">
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                  isDark
                    ? "bg-[var(--mv-accent)] text-white shadow-xs"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Dark</span>
              </button>

              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                  !isDark
                    ? "bg-[var(--mv-accent)] text-white shadow-xs"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>Light</span>
              </button>
            </div>
          </div>

          {/* 2. Font Mode Switch */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--mv-muted)]">
              Typography
            </label>
            <div className="space-y-1 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-1">
              {FONT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFont(opt.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                    font === opt.id
                      ? "bg-[var(--mv-accent-bg)] font-bold text-[var(--mv-accent-deep)]"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Type className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </div>
                  {font === opt.id && <Check className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Library Layout Mode */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--mv-muted)]">
              Library Layout
            </label>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-1">
              <button
                type="button"
                onClick={() => handleLayoutChange("shelves")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                  libraryLayout === "shelves"
                    ? "bg-[var(--mv-accent)] text-white shadow-xs"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>Shelves</span>
              </button>
              <button
                type="button"
                onClick={() => handleLayoutChange("classic")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                  libraryLayout === "classic"
                    ? "bg-[var(--mv-accent)] text-white shadow-xs"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Classic</span>
              </button>
            </div>
          </div>

          {/* 4. Session */}
          <div className="space-y-1.5 pt-1">
            <label className="text-[11px] font-bold text-[var(--mv-muted)]">
              Session
            </label>
            <div className="space-y-1">
              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--mv-muted)] transition-all hover:bg-[var(--mv-accent-bg)] hover:text-red-400"
                >
                  <LogOut className="h-3.5 w-3.5 text-red-400" />
                  <span>Sign out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
