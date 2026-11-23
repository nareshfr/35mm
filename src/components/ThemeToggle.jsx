import { useState, useEffect } from "react";
import { Sun, Moon } from "lucide-react";

export default function ThemeToggle({ className = "" }) {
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

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
      className={`mv-glass relative flex h-10 w-10 items-center justify-center
        rounded-full border border-[var(--mv-border)] text-[var(--mv-text)]
        transition-all duration-200 hover:scale-105 active:scale-95 ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-[var(--mv-accent-soft)]" />
      ) : (
        <Moon className="h-4 w-4 text-[var(--mv-accent-deep)]" />
      )}
    </button>
  );
}
