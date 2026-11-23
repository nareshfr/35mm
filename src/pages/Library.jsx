import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import Navbar from "../components/Navbar";
import {
  Star,
  Heart,
  Plus,
  Check,
  Film,
  LayoutGrid,
  Maximize2,
  Minimize2,
} from "lucide-react";
import {
  getLibrary,
  subscribeLibrary,
  addWatchlistItems,
  hydrateLibraryPosters,
} from "../services/libraryStore";
import { searchMedia } from "../services/mediaSearch";
import { openMediaDetail } from "../services/mediaDetails";
import { isInvalidPoster } from "../services/posterHydration";
import FlexCarousel from "../components/FlexCarousel";

const statuses = ["All Status", "Completed", "In Progress", "Planned"];

export default function Library({ searchQuery = "" }) {
  const [libraryItems, setLibraryItems] = useState([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [completedViewMode, setCompletedViewMode] = useState("reel");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [favorites, setFavorites] = useState(() => new Set(["m1", "m4", "s1", "mg1"]));
  const [traktResults, setTraktResults] = useState([]);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!isFullscreen) return undefined;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (document.querySelector("[data-media-detail-drawer]")) {
          return;
        }
        setIsFullscreen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullscreen]);

  useEffect(() => {
    let active = true;

    const loadLibrary = () => {
      getLibrary()
        .then((items) => {
          if (active && Array.isArray(items)) {
            setLibraryItems(items);
          }
        })
        .finally(() => {
          if (active) setIsLoadingLibrary(false);
        });
    };

    loadLibrary();
    hydrateLibraryPosters();
    const unsubscribe = subscribeLibrary(loadLibrary);

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const effectiveSearchQuery = searchQuery.startsWith("/") ? "" : searchQuery;

  useEffect(() => {
    const query = effectiveSearchQuery.trim();
    if (query.length < 2) return;

    let active = true;
    const timer = setTimeout(() => {
      searchMedia(query).then((results) => {
        if (active && Array.isArray(results)) {
          setTraktResults(results);
        }
      });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [effectiveSearchQuery]);

  const activeTraktResults =
    effectiveSearchQuery.trim().length >= 2 ? traktResults : [];

  const libraryKeys = useMemo(() => {
    const keys = new Set();
    libraryItems.forEach((m) => {
      if (m.id) keys.add(String(m.id));
      if (m.traktId) keys.add(String(m.traktId));
      if (m.title) keys.add(m.title.toLowerCase().trim());
    });
    return keys;
  }, [libraryItems]);

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredMedia = libraryItems.filter((media) => {
    const matchesCategory =
      category === "All" ||
      (category === "Movies" && media.category === "Movies") ||
      (category === "Shows" && media.category === "Shows") ||
      (category === "Books" && media.category === "Books") ||
      (category === "Manga" && media.category === "Manga");

    const matchesStatus =
      statusFilter === "All Status" ||
      (statusFilter === "Completed" && media.status === "Completed") ||
      (statusFilter === "In Progress" &&
        (media.status === "Currently Watching" || media.status === "Currently Reading")) ||
      (statusFilter === "Planned" && media.status === "Planned");

    const matchesSearch = media.title
      .toLowerCase()
      .includes(effectiveSearchQuery.trim().toLowerCase());

    return matchesCategory && matchesStatus && matchesSearch;
  });

  const carouselItems = useMemo(() => {
    return filteredMedia.map((item) => ({
      src: isInvalidPoster(item.poster) ? "" : item.poster,
      alt: item.title,
      title: item.title,
      subtitle: `${item.year || ""} · ${item.category || item.type || ""}${
        item.rating ? ` · ★ ${item.rating}` : ""
      }`,
      media: item,
    }));
  }, [filteredMedia]);

  return (
    <section className="space-y-5 pb-32 md:pb-12">
      {/* Category Pills & Status Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-nowrap max-w-full py-0.5">
          <Navbar active={category} onChange={setCategory} />
        </div>

        {/* Status Pills */}
        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap scroll-smooth py-1 pr-4 max-w-full [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {statuses.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-all ${
                statusFilter === status
                  ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                  : "border border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Count Indicator & View Toggle */}
      <div className="flex items-center justify-between border-b border-[var(--mv-border)] pb-2.5">
        <h2 className="text-sm font-bold text-[var(--mv-text)]">
          {category === "All" ? "All Media" : category}
          {statusFilter !== "All Status" ? ` · ${statusFilter}` : ""}
        </h2>

        <div className="flex items-center gap-3">
          {statusFilter === "Completed" && filteredMedia.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCompletedViewMode("reel")}
                  aria-label="Reel view"
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    completedViewMode === "reel"
                      ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Film className="h-3 w-3" />
                  <span>Reel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompletedViewMode("grid")}
                  aria-label="Grid view"
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    completedViewMode === "grid"
                      ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  <span>Grid</span>
                </button>
              </div>

              {completedViewMode === "reel" && (
                <button
                  type="button"
                  onClick={() => setIsFullscreen(true)}
                  aria-label="Enter fullscreen cinema mode"
                  title="Fullscreen Cinema Mode"
                  className="hidden md:flex items-center gap-1.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-card)] px-2.5 py-1 text-xs font-semibold text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:border-[var(--mv-accent)] transition-all cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Fullscreen</span>
                </button>
              )}
            </div>
          )}

          <span className="text-xs text-[var(--mv-muted)]" aria-live="polite">
            {filteredMedia.length}{" "}
            {filteredMedia.length === 1 ? "title" : "titles"}
          </span>
        </div>
      </div>

      {/* Media Posters Content (Reel for Completed or Well-Sized Grid) */}
      {isLoadingLibrary ? (
        <div className="rounded-2xl border border-[var(--mv-border)] p-12 text-center text-sm text-[var(--mv-muted)]">
          Loading your library...
        </div>
      ) : filteredMedia.length ? (
        statusFilter === "Completed" && completedViewMode === "reel" ? (
          <div className="relative left-1/2 -translate-x-1/2 w-screen max-w-[100vw] overflow-hidden">
            <div className="relative h-[calc(100dvh-200px)] min-h-[460px] max-h-[580px] md:h-[calc(100dvh-165px)] md:min-h-[540px] md:max-h-none w-full">
              {!isFullscreen ? (
                <FlexCarousel
                  key={`reel-${category}-${isMobile ? "m" : "d"}`}
                  items={carouselItems}
                  preset="liquid"
                  intro="none"
                  fit="portrait"
                  cardHeight={isMobile ? 0.44 : 0.62}
                  gap={isMobile ? 12 : 18}
                  radius={isMobile ? 10 : 12}
                  squeeze={isMobile ? 0.12 : 0.18}
                  focusOnClick={false}
                  captions
                  captureWheel={false}
                  onSelect={(_idx, item) => openMediaDetail(item?.media || item)}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-[var(--mv-muted)]">
                  Playing in Fullscreen Cinema Mode...
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {filteredMedia.map((media) => (
              <article
                key={media.id}
                onClick={() => openMediaDetail(media)}
                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-2 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-[var(--mv-accent)] hover:shadow-md"
              >
                {/* Media Poster Cover */}
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-black/40">
                  <img
                    src={
                      media.poster && !isInvalidPoster(media.poster)
                        ? media.poster
                        : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E"
                    }
                    alt={media.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    onError={(e) => {
                      e.target.src =
                        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E";
                    }}
                  />

                  {/* Rating Badge Top-Left */}
                  <div className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-md border border-amber-400/30 bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-md">
                    <Star className="h-2.5 w-2.5 fill-amber-300" />
                    <span>{media.rating}</span>
                  </div>

                  {/* Favorite Heart Top-Right */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(media.id);
                    }}
                    aria-label="Bookmark"
                    className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/75"
                  >
                    <Heart
                      className={`h-3 w-3 ${
                        favorites.has(media.id) || media.favorite ? "fill-rose-400 text-rose-400" : ""
                      }`}
                    />
                  </button>

                  <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[var(--mv-card)]/80 to-transparent" />
                </div>

                {/* Card Meta Content */}
                <div className="flex flex-1 flex-col justify-between pt-2">
                  <div>
                    <div className="flex items-center justify-between gap-1 text-[9px]">
                      <div className="flex items-center gap-1">
                        <span className="rounded bg-[var(--mv-accent-bg)] px-1.5 py-0.5 font-bold text-[var(--mv-accent-deep)]">
                          {media.category}
                        </span>
                        {media.season && (
                          <span className="rounded border border-[var(--mv-border)] px-1 py-0.5 font-semibold text-[var(--mv-text)]">
                            S{media.season}
                          </span>
                        )}
                      </div>
                      <span className="text-[var(--mv-muted)]">
                        {media.year}
                      </span>
                    </div>

                    <h3 className="mt-1 line-clamp-1 text-xs font-bold text-[var(--mv-text)]" title={media.title}>
                      {media.title}
                    </h3>
                  </div>

                  <p className="mt-0.5 line-clamp-1 text-[10px] text-[var(--mv-muted)]">
                    {media.genres.join(", ")}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <p className="rounded-2xl border border-dashed border-[var(--mv-border)] p-12 text-center text-sm text-[var(--mv-muted)]">
          No titles found matching your search and filter criteria.
        </p>
      )}

      {/* Trakt Global Catalog Results (When searching) */}
      {activeTraktResults.length > 0 && (
        <div className="space-y-3 border-t border-[var(--mv-border)] pt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#ED1C24]/15 px-2 py-0.5 text-[10px] font-bold text-[#ED1C24] uppercase">
                Trakt API v2
              </span>
              <h3 className="text-xs font-bold text-[var(--mv-text)] sm:text-sm">
                Trakt Global Catalog Results
              </h3>
            </div>
            <span className="text-[11px] text-[var(--mv-muted)]">
              {activeTraktResults.length} matches
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {activeTraktResults.map((media) => {
              const inLib =
                (media.id && libraryKeys.has(String(media.id))) ||
                (media.traktId && libraryKeys.has(String(media.traktId))) ||
                (media.title && libraryKeys.has(media.title.toLowerCase().trim()));

              return (
                <article
                  key={media.id}
                  onClick={() => openMediaDetail(media)}
                  className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-2 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-[var(--mv-accent)] hover:shadow-md"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-black/40">
                    <img
                      src={
                        media.poster && !isInvalidPoster(media.poster)
                          ? media.poster
                          : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E"
                      }
                      alt={media.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      onError={(e) => {
                        e.target.src =
                          "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='450' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%2318181b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2371717a' font-family='sans-serif' font-size='14'%3ENo Poster%3C/text%3E%3C/svg%3E";
                      }}
                    />
                    {media.rating && (
                      <div className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-md border border-amber-400/30 bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-md">
                        <Star className="h-2.5 w-2.5 fill-amber-300" />
                        <span>{media.rating}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between pt-2">
                    <div>
                      <div className="flex items-center justify-between gap-1 text-[9px]">
                        <span className="rounded bg-[var(--mv-accent-bg)] px-1.5 py-0.5 font-bold text-[var(--mv-accent-deep)]">
                          {media.category}
                        </span>
                        <span className="text-[var(--mv-muted)]">{media.year}</span>
                      </div>
                      <h3
                        className="mt-1 line-clamp-1 text-xs font-bold text-[var(--mv-text)]"
                        title={media.title}
                      >
                        {media.title}
                      </h3>
                    </div>

                    <div className="mt-2 flex items-center justify-between pt-1 border-t border-[var(--mv-border)]/50 gap-1">
                      <p className="line-clamp-1 text-[10px] text-[var(--mv-muted)] min-w-0">
                        {media.genres.join(", ") || "Global title"}
                      </p>

                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await addWatchlistItems([media]);
                        }}
                        disabled={inLib}
                        className={`shrink-0 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition-all ${
                          inLib
                            ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                            : "border border-[var(--mv-accent)] bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)] hover:bg-[var(--mv-accent)] hover:text-[var(--mv-active-text)]"
                        }`}
                      >
                        {inLib ? (
                          <>
                            <Check className="h-2.5 w-2.5" />
                            <span>In Library</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-2.5 w-2.5" />
                            <span>Add</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
      {/* Fullscreen Cinema Reel Portal */}
      {isFullscreen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-40 flex flex-col bg-black/95 text-white backdrop-blur-md overflow-hidden select-none"
            role="dialog"
            aria-modal="true"
            aria-label="Completed Titles Cinema Reel"
          >
            {/* Minimal Floating Top Bar */}
            <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-4 bg-gradient-to-b from-black/90 via-black/40 to-transparent">
              {/* Category Pills */}
              <div className="flex items-center gap-2 flex-nowrap overflow-x-auto no-scrollbar whitespace-nowrap scroll-smooth py-1 px-1 -mx-1 max-w-full [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {["All", "Movies", "Shows", "Books", "Manga"].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      category === cat
                        ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                        : "bg-white/10 text-white/70 hover:bg-white/20 hover:text-white"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Right Controls: Count + Exit Button */}
              <div className="flex items-center gap-3">
                <span className="text-xs text-white/50">
                  {filteredMedia.length} {filteredMedia.length === 1 ? "title" : "titles"}
                </span>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  className="flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-all cursor-pointer"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Exit (Esc)</span>
                </button>
              </div>
            </header>

            {/* Fullscreen FlexCarousel Stage */}
            <div className="relative h-full w-full">
              <FlexCarousel
                key={`fullscreen-${category}`}
                items={carouselItems}
                preset="liquid"
                intro="none"
                fit="portrait"
                cardHeight={0.64}
                gap={20}
                radius={14}
                squeeze={0.18}
                focusOnClick={false}
                captions
                onSelect={(_idx, item) => openMediaDetail(item?.media || item)}
              />
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
