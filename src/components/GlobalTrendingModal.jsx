import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Flame, Star, Plus, Check } from "lucide-react";

export default function GlobalTrendingModal({
  isOpen,
  initialTab = "movies",
  movies = [],
  shows = [],
  onClose,
  onOpenDetail,
  onQuickAdd,
  isInLibrary,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);

  // Sync tab when initialTab changes
  if (prevInitialTab !== initialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  // Lock body scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Handle Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const items = activeTab === "movies" ? movies : shows;
  const currentCategory = activeTab === "shows" ? "Shows" : "Movies";

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 sm:p-6 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-5xl flex-col rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mv-border)] bg-[var(--mv-card)]/95 px-6 py-4 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#ED1C24]/20 to-amber-500/20 text-[#ED1C24]">
              <Flame className="h-5 w-5 fill-current" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-[var(--mv-text)] sm:text-xl">
                  Global Trending Now
                </h2>
                <span className="rounded-full bg-[var(--mv-accent-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mv-accent-deep)]">
                  Top {items.length}
                </span>
              </div>
              <p className="text-xs text-[var(--mv-muted)]">
                Community watch counts across cinema and prestige television.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Segmented Tab Pill */}
            <div className="flex items-center rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab("movies")}
                className={`rounded-md px-3 py-1 transition-all ${
                  activeTab === "movies"
                    ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                Movies
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("shows")}
                className={`rounded-md px-3 py-1 transition-all ${
                  activeTab === "shows"
                    ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                    : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                }`}
              >
                TV Shows
              </button>
            </div>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] transition-colors hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-text)]"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Modal Body */}
        <div
          data-lenis-prevent
          className="flex-1 overflow-y-auto p-6 sm:p-8 overscroll-contain"
        >
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((item, index) => {
              const itemWithCategory = { ...item, category: currentCategory };
              const inLib = isInLibrary?.(itemWithCategory);

              return (
                <article
                  key={item.id || item.slug || index}
                  onClick={() => {
                    onClose();
                    onOpenDetail?.(itemWithCategory);
                  }}
                  className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-bg)] shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-[var(--mv-accent)] hover:shadow-xl"
                >
                  {/* Poster Thumbnail */}
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/40">
                    <img
                      src={item.poster}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      onError={(e) => {
                        e.currentTarget.src =
                          "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
                      }}
                    />

                    {/* Rank Indicator */}
                    <div className="absolute left-2.5 top-2.5 flex items-center justify-center rounded-lg border border-white/20 bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white shadow-xs backdrop-blur-md">
                      #{index + 1}
                    </div>

                    {/* Rating Badge */}
                    <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full border border-amber-400/30 bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-amber-300 shadow-xs backdrop-blur-md">
                      <Star className="h-3 w-3 fill-amber-300" />
                      <span className="tabular-nums">{item.rating}</span>
                    </div>

                    {/* Hover Quick-Add Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickAdd?.(itemWithCategory);
                      }}
                      title={inLib ? "In Watchlist / Library" : "Add to Watchlist"}
                      aria-label={inLib ? "In Watchlist / Library" : "Add to Watchlist"}
                      className={`absolute bottom-2.5 right-2.5 grid h-7 w-7 place-items-center rounded-full border shadow-md backdrop-blur-md transition-all active:scale-95 ${
                        inLib
                          ? "border-[var(--mv-accent)] bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-sm"
                          : "border-white/30 bg-black/70 text-white hover:border-[var(--mv-accent)] hover:bg-[var(--mv-accent)]"
                      }`}
                    >
                      {inLib ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      ) : (
                        <Plus className="h-4 w-4 stroke-[2.5]" />
                      )}
                    </button>
                  </div>

                  {/* Metadata */}
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <h4 className="line-clamp-1 text-xs font-bold text-[var(--mv-text)] sm:text-sm">
                        {item.title}
                      </h4>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--mv-muted)]">
                        {item.year} · {item.genres?.[0] || (activeTab === "shows" ? "Series" : "Cinema")}
                      </p>
                    </div>

                    {item.watchers > 0 && (
                      <div className="mt-2 flex items-center gap-1 text-[10px] text-[var(--mv-muted)]">
                        <Flame className="h-3 w-3 text-[#ED1C24] fill-current" />
                        <span className="tabular-nums">{item.watchers} watching</span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
