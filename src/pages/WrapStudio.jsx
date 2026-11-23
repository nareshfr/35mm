import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Download,
  Link2,
  Check,
  Sparkles,
  Flame,
  RotateCw,
  X,
  Share2,
  ChevronDown,
} from "lucide-react";
import {
  getWrapData,
  getWrapPrivacy,
  setWrapPrivacy,
} from "../services/wrapService";
import { exportWrapStory } from "../utils/exportWrapStory";
import { openMediaDetail } from "../services/mediaDetails";

const TEMPLATES = [
  { id: "archive", label: "Archive" },
  { id: "dusk", label: "Dusk" },
  { id: "zine", label: "Zine" },
];

function InstagramIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function StoryPreviewCard({
  wrapData,
  activeTheme,
  gridSize,
  selectedPosters,
  monthNum,
  periodYear,
  userHandle,
  className = "",
}) {
  return (
    <div
      className={`aspect-[9/16] w-full rounded-2xl overflow-hidden shadow-2xl p-4 flex flex-col justify-between border transition-all duration-200 select-none relative ${
        activeTheme === "archive"
          ? "bg-[#09090B] text-white border-white/10"
          : activeTheme === "dusk"
          ? "bg-[#100A14] text-white border-white/10"
          : "bg-[#0B0A0D] text-white border-white/10"
      } ${className}`}
      style={
        activeTheme === "zine"
          ? {
              background: "radial-gradient(ellipse at 20% 15%, rgba(235, 175, 120, 0.15), #0B0A0D 70%)",
            }
          : {}
      }
    >
      {/* Wandering Dusk Ambient Backdrop */}
      {activeTheme === "dusk" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {selectedPosters[0]?.poster && (
            <img
              src={selectedPosters[0].poster}
              alt=""
              className="h-full w-full object-cover opacity-25 blur-md scale-110"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#2D0F25]/85 via-[#170A1A]/90 to-[#0A080E]/98" />
        </div>
      )}

      {/* TEMPLATE 1: ARCHIVE GRID (Viewfinder Crosshairs + Crimson Italic) */}
      {activeTheme === "archive" && (
        <>
          {/* Viewfinder Hairlines */}
          <div className="pointer-events-none absolute inset-x-0 top-[26%] border-b border-white/15" />
          <div className="pointer-events-none absolute inset-x-0 top-[73%] border-b border-white/15" />
          <div className="pointer-events-none absolute inset-y-0 left-[35%] border-r border-white/15" />
          <div className="pointer-events-none absolute inset-y-0 left-[68%] border-r border-white/15" />

          {/* Header */}
          <div className="relative z-10">
            <div className="leading-tight">
              <span className="font-instrument italic text-xl text-[#E11D48] mr-1.5">
                Amidst
              </span>
              <span className="font-sans font-bold text-sm tracking-tight text-white">
                the 2K26
              </span>
            </div>
            <h3 className="font-sans font-bold text-lg tracking-tighter uppercase text-white leading-tight">
              {wrapData?.periodType === "monthly" ? "November Archive." : "Frames That Stayed."}
            </h3>
            <div className="flex items-center justify-between text-[8px] font-space-mono text-white/40 mt-1 uppercase">
              <span>2K26 · {monthNum}/26 · {userHandle}</span>
              <span className="text-[#E11D48] font-bold">→ 35MM</span>
            </div>
          </div>

          {/* Grid */}
          <div
            className={`my-auto grid gap-1.5 relative z-10 ${
              gridSize === 4 ? "grid-cols-2" : "grid-cols-3"
            }`}
          >
            {selectedPosters.map((t, idx) => (
              <div
                key={`story-archive-${idx}`}
                className="aspect-[2/3] w-full rounded-md overflow-hidden bg-black/40 shadow-xs border border-white/10 relative"
              >
                <img
                  src={t?.poster}
                  alt={t?.title || "Poster"}
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.src =
                      "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                  }}
                />
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="relative z-10 pt-1.5 border-t border-white/10 space-y-1">
            <div className="text-[9px] font-sans font-bold uppercase tracking-wide text-white">
              {wrapData?.totalLogged} TITLES · {wrapData?.estimatedHours}H · {wrapData?.topGenre}
            </div>
            <p className="text-[8px] font-instrument italic text-white/50 truncate">
              "{wrapData?.highlightNote}"
            </p>
            <div className="flex items-center justify-between text-[7px] font-space-mono text-white/30 uppercase pt-0.5">
              <span>35MM · A PERSONAL ARCHIVE</span>
              <span>35MM.APP</span>
            </div>
          </div>
        </>
      )}

      {/* TEMPLATE 2: WANDERING DUSK (Script + Lowercase Sans) */}
      {activeTheme === "dusk" && (
        <>
          {/* Header */}
          <div className="relative z-10 flex items-start justify-between">
            <div>
              <div className="font-pinyon text-2xl text-[#E5B4B4] leading-none">
                The
              </div>
              <h3 className="font-sans font-bold text-xl tracking-tight text-white leading-none mt-0.5 lowercase">
                {wrapData?.periodType === "monthly" ? "november" : "2026"}
              </h3>
              <span className="font-sans font-bold text-xl tracking-tight text-white/80 leading-none lowercase">
                archive.
              </span>
            </div>
            <div className="text-right text-[8px] font-space-mono">
              <div className="font-bold text-white/80">2K26</div>
              <div className="text-[#E5B4B4] mt-0.5">→ STORIES</div>
            </div>
          </div>

          {/* Floating Rounded Mosaic */}
          <div
            className={`my-auto grid gap-1.5 relative z-10 p-1.5 rounded-xl bg-black/25 backdrop-blur-xs border border-white/10 ${
              gridSize === 4 ? "grid-cols-2" : "grid-cols-3"
            }`}
          >
            {selectedPosters.map((t, idx) => (
              <div
                key={`story-dusk-${idx}`}
                className="aspect-[2/3] w-full rounded-md overflow-hidden bg-black/40 shadow-xs border border-white/10 relative"
              >
                <img
                  src={t?.poster}
                  alt={t?.title || "Poster"}
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.src =
                      "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                  }}
                />
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="relative z-10 pt-1.5 space-y-1">
            <div className="text-[8px] font-space-mono text-[#E5B4B4] uppercase">
              {monthNum} / {periodYear}
            </div>
            <p className="text-[9px] font-sans text-white/90 leading-tight">
              "{wrapData?.totalLogged} stories watched & read, led by {wrapData?.topGenre?.toLowerCase()}."
            </p>
            <div className="flex items-center justify-between text-[7px] font-space-mono text-white/40 uppercase pt-0.5">
              <span>by {userHandle}</span>
              <span>35MM.APP</span>
            </div>
          </div>
        </>
      )}

      {/* TEMPLATE 3: EDITORIAL ZINE (Vertical Side Type + High Contrast) */}
      {activeTheme === "zine" && (
        <div className="h-full flex gap-2">
          {/* Vertical Side Metadata */}
          <div className="[writing-mode:vertical-rl] rotate-180 text-[7px] font-space-mono tracking-widest text-white/30 uppercase select-none shrink-0 py-1 flex items-center justify-between">
            <span>35MM ARCHIVE</span>
            <span>///</span>
            <span>{userHandle}</span>
          </div>

          {/* Main Zine Area */}
          <div className="flex-1 flex flex-col justify-between">
            {/* Header */}
            <div>
              <div className="text-[8px] font-space-mono text-[#E09F55]">
                26 / {monthNum}
              </div>
              <h3 className="font-sans font-bold text-base tracking-tight text-white leading-tight mt-0.5">
                frames that <span className="text-[#E09F55]">stayed.</span>
              </h3>
            </div>

            {/* Grid */}
            <div
              className={`my-auto grid gap-1 relative z-10 ${
                gridSize === 4 ? "grid-cols-2" : "grid-cols-3"
              }`}
            >
              {selectedPosters.map((t, idx) => (
                <div
                  key={`story-zine-${idx}`}
                  className="aspect-[2/3] w-full rounded-md overflow-hidden bg-black/40 shadow-xs border border-white/10 relative"
                >
                  <img
                    src={t?.poster}
                    alt={t?.title || "Poster"}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.src =
                        "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                    }}
                  />
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="pt-1.5 border-t border-white/10 space-y-0.5">
              <div className="text-[8px] font-space-mono font-bold text-white uppercase truncate">
                TITLES {wrapData?.totalLogged} · {wrapData?.estimatedHours}H · {wrapData?.topGenre}
              </div>
              <p className="text-[8px] font-instrument italic text-white/50 truncate">
                "{wrapData?.highlightNote}"
              </p>
              <div className="text-[7px] font-space-mono text-white/30 text-right uppercase">
                35MM.APP
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WrapStudio({
  userId = null,
  onBack,
  onNavigate,
  onOpenFusion,
}) {
  const [periodType, setPeriodType] = useState("monthly"); // 'monthly' | 'yearly'
  const [selectedMonth, setSelectedMonth] = useState(11); // 1-12
  const [selectedYear, setSelectedYear] = useState(2026);
  const [wrapData, setWrapData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Indie-Zine Studio Customizer State
  const [activeTheme, setActiveTheme] = useState("archive"); // 'archive' | 'dusk' | 'zine'
  const [gridSize, setGridSize] = useState(9); // 4 | 6 | 9
  const [selectedTitleIds, setSelectedTitleIds] = useState([]);
  const [isPublic, setIsPublic] = useState(() => getWrapPrivacy());
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [shareToast, setShareToast] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showSplitMenu, setShowSplitMenu] = useState(false);
  const splitMenuRef = useRef(null);

  // Close split menu on click outside
  useEffect(() => {
    if (!showSplitMenu) return undefined;
    const handleClickOutside = (e) => {
      if (splitMenuRef.current && !splitMenuRef.current.contains(e.target)) {
        setShowSplitMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showSplitMenu]);

  // Lock body scroll when Story Modal is open
  useEffect(() => {
    if (!showStoryModal) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showStoryModal]);

  // Load wrap data
  useEffect(() => {
    let active = true;
    getWrapData({
      userId,
      periodType,
      year: selectedYear,
      month: selectedMonth,
    })
      .then((data) => {
        if (active) {
          setWrapData(data);
          // Auto-select first N titles based on gridSize
          const topList = data.topTitles || [];
          setSelectedTitleIds(topList.slice(0, 9).map((t) => t.id || t.title));
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          console.warn("Failed to load wrap data:", err);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [userId, periodType, selectedYear, selectedMonth]);

  const handleTogglePrivacy = (e) => {
    const nextVal = e.target.checked;
    setIsPublic(nextVal);
    setWrapPrivacy(nextVal);
  };

  // Curated titles active in Story
  const selectedPosters = useMemo(() => {
    if (!wrapData?.topTitles) return [];
    const all = wrapData.topTitles;
    const selectedSet = new Set(selectedTitleIds);
    const chosen = all.filter((item) => selectedSet.has(item.id || item.title));

    // If fewer than gridSize, fill with remaining items
    if (chosen.length < gridSize) {
      const remaining = all.filter((item) => !selectedSet.has(item.id || item.title));
      return [...chosen, ...remaining].slice(0, gridSize);
    }
    return chosen.slice(0, gridSize);
  }, [wrapData, selectedTitleIds, gridSize]);

  const handleToggleTitle = (item) => {
    const key = item.id || item.title;
    setSelectedTitleIds((prev) => {
      if (prev.includes(key)) {
        // Only allow unselecting if more than 2 items
        if (prev.length <= 2) return prev;
        return prev.filter((id) => id !== key);
      }
      if (prev.length >= gridSize) {
        // Replace oldest
        return [...prev.slice(1), key];
      }
      return [...prev, key];
    });
  };

  const handleExportPNG = async () => {
    if (!wrapData || isExporting) return;
    setIsExporting(true);
    try {
      await exportWrapStory({
        wrapData,
        selectedTitles: selectedPosters,
        template: activeTheme,
        gridSize,
        showRating: false,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareStory = async () => {
    if (!wrapData || isExporting || isSharing) return;
    setIsSharing(true);
    try {
      const result = await exportWrapStory({
        wrapData,
        selectedTitles: selectedPosters,
        template: activeTheme,
        gridSize,
        showRating: false,
        returnBlob: true,
      });

      if (result?.blob && navigator.share && navigator.canShare) {
        const file = new File([result.blob], result.filename || "35mm-story.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `35mm ${wrapData.periodLabel || "Wrap"}`,
            text: `My 35mm ${wrapData.periodLabel} Story`,
          });
          return;
        }
      }

      await exportWrapStory({
        wrapData,
        selectedTitles: selectedPosters,
        template: activeTheme,
        gridSize,
        showRating: false,
      });
      setShareToast("Story PNG downloaded! Open Instagram to share to your Story.");
      setTimeout(() => setShareToast(null), 4000);
    } catch (err) {
      if (err.name !== "AbortError") {
        console.warn("Share failed:", err);
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyLink = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard?.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  const isOwnWrap = !userId || wrapData?.isOwn;
  const periodYear = wrapData?.year || selectedYear || 2026;
  const monthNum = wrapData?.month ? String(wrapData.month).padStart(2, "0") : "11";
  const userHandle = wrapData?.user?.handle || "@curator";

  return (
    <div className="space-y-6 sm:space-y-8 font-sans text-[var(--mv-text)] select-none px-4 pb-32 md:pb-12 w-full max-w-full overflow-hidden">
      {/* 1. Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-black/10 dark:border-white/10">
        {/* Left: Back */}
        <button
          type="button"
          onClick={onBack || (() => onNavigate?.("Profile"))}
          aria-label="Go back"
          title="Back"
          className="h-[34px] w-[34px] rounded-full border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] flex items-center justify-center transition-all active:scale-95 outline-none focus:outline-none cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        {/* Right: Period Switcher + Dropdown + Privacy */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Tactile 35mm Crimson Split-Button */}
          {isOwnWrap && (
            <div
              ref={splitMenuRef}
              className="relative inline-flex items-stretch rounded-full border border-rose-400/35 bg-gradient-to-b from-[#e11d48] to-[#be123c] text-white shadow-[0_0_24px_-4px_rgba(225,29,72,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all hover:brightness-105 active:scale-[0.99]"
            >
              {/* Left Primary Half: Opens Modal */}
              <button
                type="button"
                onClick={() => setShowStoryModal(true)}
                className="inline-flex items-center gap-1.5 pl-3.5 pr-2 py-1.5 text-xs font-bold text-white outline-none focus:outline-none cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share Story</span>
              </button>

              {/* Internal 1px Divider */}
              <div className="w-[1px] my-1 bg-white/20" />

              {/* Right Chevron Half: Quick Dropdown */}
              <button
                type="button"
                onClick={() => setShowSplitMenu((v) => !v)}
                aria-label="More share options"
                aria-expanded={showSplitMenu}
                className="inline-flex items-center justify-center pl-1.5 pr-2.5 py-1.5 text-xs font-bold text-white/90 hover:text-white outline-none focus:outline-none cursor-pointer"
              >
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${showSplitMenu ? "rotate-180" : ""}`} />
              </button>

              {/* Split Dropdown Menu */}
              {showSplitMenu && (
                <div
                  className="absolute right-0 top-full mt-2 z-50 min-w-[200px] rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--mv-card)]/95 dark:bg-[#141216]/95 backdrop-blur-xl p-1.5 shadow-2xl text-xs font-medium text-[var(--mv-text)] animate-in fade-in zoom-in-95 duration-100"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowSplitMenu(false);
                      handleExportPNG();
                    }}
                    disabled={isExporting}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer outline-none focus:outline-none disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                    <span className="truncate">Save PNG (1080×1920)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowSplitMenu(false);
                      handleCopyLink();
                    }}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer outline-none focus:outline-none"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="text-emerald-500">Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5 text-[var(--mv-muted)] shrink-0" />
                        <span>Copy Share Link</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Segmented Period Switcher */}
          <div className="inline-flex rounded-full border border-black/10 dark:border-white/10 p-0.5 bg-black/5 dark:bg-white/5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPeriodType("monthly")}
              className={`rounded-full px-3 py-1 transition-all outline-none focus:outline-none ${
                periodType === "monthly"
                  ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setPeriodType("yearly")}
              className={`rounded-full px-3 py-1 transition-all outline-none focus:outline-none ${
                periodType === "yearly"
                  ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              Yearly
            </button>
          </div>

          {/* Period Dropdown */}
          {periodType === "monthly" ? (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              aria-label="Select Month"
              className="rounded-full border border-black/10 dark:border-white/10 bg-transparent px-3 py-1 text-xs font-semibold text-[var(--mv-text)] outline-none focus:outline-none cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            >
              <option value={11} className="bg-[var(--mv-card)] text-[var(--mv-text)]">Nov 2026</option>
              <option value={10} className="bg-[var(--mv-card)] text-[var(--mv-text)]">Oct 2026</option>
              <option value={9} className="bg-[var(--mv-card)] text-[var(--mv-text)]">Sep 2026</option>
              <option value={8} className="bg-[var(--mv-card)] text-[var(--mv-text)]">Aug 2026</option>
            </select>
          ) : (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Select Year"
              className="rounded-full border border-black/10 dark:border-white/10 bg-transparent px-3 py-1 text-xs font-semibold text-[var(--mv-text)] outline-none focus:outline-none cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            >
              <option value={2026} className="bg-[var(--mv-card)] text-[var(--mv-text)]">2026</option>
              <option value={2025} className="bg-[var(--mv-card)] text-[var(--mv-text)]">2025</option>
            </select>
          )}

          {/* Privacy Switch (Only on own wrap) */}
          {isOwnWrap && (
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-text)] select-none ml-1">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={handleTogglePrivacy}
                className="sr-only peer"
              />
              <div className="w-8 h-4 bg-black/20 dark:bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[var(--mv-accent)] relative" />
              <span className="hidden sm:inline">Show on Profile</span>
            </label>
          )}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && !wrapData && (
        <div className="py-20 text-center text-sm text-[var(--mv-muted)]">
          <RotateCw className="h-5 w-5 animate-spin mx-auto mb-2 opacity-50" />
          <span>Curating wrap data...</span>
        </div>
      )}

      {/* 2. Main 2-Column Studio Grid */}
      {wrapData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column (lg:col-span-7) — Editorial Summary */}
          <section className="lg:col-span-7 space-y-8">
            {/* Header Titles */}
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                {periodType === "monthly" ? "Monthly Overview" : "Annual Milestone"}
              </span>
              <h1 className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight text-[var(--mv-text)]">
                {wrapData.periodLabel}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[var(--mv-muted)]">
                {wrapData.formatBreakdown
                  ?.filter((f) => f.count > 0)
                  ?.map((f) => `${f.count} ${f.format}`)
                  ?.join(" · ") || `Archived logs for ${wrapData.user?.name}.`}
              </p>
            </div>

            {/* Typographic 3-Column Swiss Stat Strip (hairline separated) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-4 py-4 border-y border-black/10 dark:border-white/10 text-left">
              <div className="space-y-1">
                <span className="text-3xl sm:text-4xl font-bold tracking-tighter tabular-nums text-[var(--mv-text)]">
                  {wrapData.totalLogged}
                </span>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                  Titles Logged
                </p>
              </div>

              <div className="space-y-1 border-l border-black/10 dark:border-white/10 pl-2.5 sm:pl-6">
                <span className="text-3xl sm:text-4xl font-bold tracking-tighter tabular-nums text-[var(--mv-text)]">
                  {wrapData.estimatedHours}h
                </span>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                  Hours Logged
                </p>
              </div>

              <div className="space-y-1 border-l border-black/10 dark:border-white/10 pl-2.5 sm:pl-6">
                <span className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--mv-text)] truncate block">
                  {wrapData.topGenre}
                </span>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                  Top Genre
                </p>
              </div>
            </div>

            {/* Top Standouts & Story Curate Shelf */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mv-text)]">
                    Top Standouts
                  </h3>
                  <p className="text-xs text-[var(--mv-muted)]">
                    Tap any title to toggle inclusion in your Story grid ({selectedPosters.length}/{gridSize} active).
                  </p>
                </div>
                <span className="text-xs text-[var(--mv-muted)] tabular-nums">
                  {wrapData.topTitles?.length || 0} Titles
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 sm:gap-3">
                {(wrapData.topTitles || []).map((titleItem) => {
                  const key = titleItem.id || titleItem.title;
                  const isSelected = selectedPosters.some((p) => (p.id || p.title) === key);

                  return (
                    <div
                      key={`top-${key}`}
                      onClick={() => handleToggleTitle(titleItem)}
                      className={`group cursor-pointer flex flex-col relative transition-all duration-200 ${
                        isSelected
                          ? "opacity-100"
                          : "opacity-45 hover:opacity-80"
                      }`}
                    >
                      <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#181619] shadow-xs">
                        <img
                          src={titleItem.poster}
                          alt={titleItem.title}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src =
                              "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                          }}
                          className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                        {/* Minimal Understated Checkmark Dot when Selected */}
                        {isSelected && (
                          <div className="absolute top-2 left-2 h-5 w-5 rounded-full bg-black/70 backdrop-blur-xs flex items-center justify-center text-white shadow-xs">
                            <Check className="h-3 w-3 stroke-[2.5]" />
                          </div>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-col">
                        <h4
                          onClick={(e) => {
                            e.stopPropagation();
                            openMediaDetail(titleItem);
                          }}
                          title="Open detail"
                          className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] hover:text-[var(--mv-accent)] transition-colors"
                        >
                          {titleItem.title}
                        </h4>
                        <p className="text-[10px] tabular-nums text-[var(--mv-muted)] truncate">
                          {titleItem.year} · {titleItem.category || "Cinema"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Concise 1-Line Highlight Callout */}
            <div className="border-l-2 border-[var(--mv-accent)] pl-3.5 py-1">
              <p className="text-xs sm:text-sm text-[var(--mv-text)] font-medium leading-relaxed">
                "{wrapData.highlightNote}"
              </p>
            </div>
          </section>

          {/* Right Column (lg:col-span-5) */}
          <section className="lg:col-span-5 space-y-5">
            {isOwnWrap ? (
              /* LIVE 9:16 INSTAGRAM STORY STUDIO */
              <div className="w-full max-w-[290px] mx-auto space-y-2.5">
                {/* SCALED 9:16 LIVE PREVIEW CARD */}
                <StoryPreviewCard
                  wrapData={wrapData}
                  activeTheme={activeTheme}
                  gridSize={gridSize}
                  selectedPosters={selectedPosters}
                  monthNum={monthNum}
                  periodYear={periodYear}
                  userHandle={userHandle}
                  className="max-w-[290px] mx-auto"
                />

                {/* ROW 1: TEMPLATES (Single Crisp Segmented Bar) */}
                <div className="w-full max-w-[290px] mx-auto grid grid-cols-3 p-1 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 gap-1">
                  {TEMPLATES.map((tmpl) => (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => setActiveTheme(tmpl.id)}
                      className={`py-1.5 text-xs font-semibold rounded-lg transition-all outline-none focus:outline-none ${
                        activeTheme === tmpl.id
                          ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs font-bold"
                          : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                      }`}
                    >
                      {tmpl.label}
                    </button>
                  ))}
                </div>

                {/* ROW 2: GRID + ACTIONS */}
                <div className="w-full max-w-[290px] mx-auto flex items-center justify-between gap-2">
                  {/* Left: Compact Grid Pills (4, 6, 9) */}
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10">
                    {[4, 6, 9].map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setGridSize(size)}
                        className={`h-7 w-7 rounded-lg text-xs font-bold tabular-nums transition-all flex items-center justify-center outline-none focus:outline-none ${
                          gridSize === size
                            ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-xs"
                            : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>

                  {/* Right: Download PNG (flex-1) + Copy Share Link Icon */}
                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={handleExportPNG}
                      disabled={isExporting}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--mv-accent)] px-3 py-2 text-xs font-bold text-[var(--mv-active-text)] shadow-xs transition-all hover:opacity-90 active:scale-95 disabled:opacity-50 whitespace-nowrap outline-none focus:outline-none cursor-pointer"
                    >
                      {isExporting ? (
                        <>
                          <RotateCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                          <span className="whitespace-nowrap font-bold">Rendering...</span>
                        </>
                      ) : (
                        <>
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span className="whitespace-nowrap font-bold">Save PNG</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyLink}
                      title={copiedLink ? "Copied!" : "Copy share link"}
                      aria-label="Copy share link"
                      className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/10 dark:hover:bg-white/10 transition-all active:scale-95 outline-none focus:outline-none"
                    >
                      {copiedLink ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* FRIEND WRAP VIEW — COMPACT TASTE FUSION CARD */
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] p-5 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Taste Fusion Comparison</span>
                </div>

                <div className="flex items-center gap-3">
                  <img
                    src={wrapData.user?.avatar}
                    alt={wrapData.user?.name}
                    className="h-12 w-12 rounded-full border border-black/10 dark:border-white/10 object-cover shadow-xs"
                  />
                  <div>
                    <h4 className="text-sm font-bold text-[var(--mv-text)]">
                      {wrapData.user?.name}
                    </h4>
                    <p className="text-xs text-[var(--mv-muted)]">
                      {wrapData.user?.archetype}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[var(--mv-muted)] leading-relaxed">
                  You & {wrapData.user?.name?.split(" ")[0]} share high affinity in {wrapData.topGenre} narratives.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    if (onOpenFusion) {
                      onOpenFusion(wrapData.user?.id || "f1");
                    } else if (onNavigate) {
                      onNavigate("Taste Fusion");
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--mv-accent)] px-4 py-2 text-xs font-bold text-[var(--mv-active-text)] shadow-xs transition-all hover:opacity-90 active:scale-95"
                >
                  <Flame className="h-3.5 w-3.5" />
                  <span>Open Taste Fusion →</span>
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {/* 3. Instagram Story Share & Customizer Modal (Portal) */}
      {showStoryModal && wrapData && typeof document !== "undefined" && createPortal(
        <div
          data-lenis-prevent
          onClick={() => setShowStoryModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm md:max-w-2xl rounded-3xl border border-white/10 bg-[#0F0D11] text-white p-4 sm:p-6 shadow-2xl space-y-4 my-auto relative animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full border border-white/15 bg-white/10 flex items-center justify-center text-white shrink-0">
                  <Share2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">
                    Story Studio
                  </h3>
                  <p className="text-[10px] text-white/50">
                    9:16 Editorial · {wrapData.periodLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowStoryModal(false)}
                aria-label="Close"
                className="h-8 w-8 rounded-full border border-white/10 bg-white/5 text-white/70 hover:text-white flex items-center justify-center transition-all cursor-pointer outline-none focus:outline-none"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body: 2-Column on Desktop (md:), Stacked on Mobile (<md) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              {/* Left Column (Desktop) / Top (Mobile): Live Scaled 9:16 Preview */}
              <div className="md:col-span-6 flex justify-center items-center w-full">
                <div className="w-full max-w-[210px] sm:max-w-[240px] md:max-w-[260px]">
                  <StoryPreviewCard
                    wrapData={wrapData}
                    activeTheme={activeTheme}
                    gridSize={gridSize}
                    selectedPosters={selectedPosters}
                    monthNum={monthNum}
                    periodYear={periodYear}
                    userHandle={userHandle}
                    className="max-h-[46vh] md:max-h-[460px] mx-auto shadow-2xl"
                  />
                </div>
              </div>

              {/* Right Column (Desktop) / Bottom (Mobile): Customizer Controls */}
              <div className="md:col-span-6 flex flex-col justify-between space-y-3.5">
                {/* Template Selection Pills */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/40">
                    Story Template
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                    {TEMPLATES.map((tmpl) => (
                      <button
                        key={tmpl.id}
                        type="button"
                        onClick={() => setActiveTheme(tmpl.id)}
                        className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer outline-none focus:outline-none ${
                          activeTheme === tmpl.id
                            ? "bg-[var(--mv-accent)] text-white shadow-xs font-bold"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {tmpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Grid Size Selection */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/40">
                    Grid Format
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                    {[
                      { size: 4, label: "4 (2×2)" },
                      { size: 6, label: "6 (3×2)" },
                      { size: 9, label: "9 (3×3)" },
                    ].map(({ size, label }) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setGridSize(size)}
                        className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer outline-none focus:outline-none ${
                          gridSize === size
                            ? "bg-white/20 text-white shadow-xs"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleShareStory}
                    disabled={isSharing || isExporting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#e11d48] to-[#be123c] py-3 text-xs font-bold text-white shadow-[0_0_24px_-4px_rgba(225,29,72,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] border border-rose-400/35 hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50 outline-none focus:outline-none"
                  >
                    {isSharing ? (
                      <>
                        <RotateCw className="h-4 w-4 animate-spin shrink-0" />
                        <span>Preparing Story...</span>
                      </>
                    ) : (
                      <>
                        <InstagramIcon className="h-4 w-4 shrink-0" />
                        <span>Share to Instagram Story</span>
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleExportPNG}
                      disabled={isExporting}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition-all cursor-pointer outline-none focus:outline-none disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="whitespace-nowrap font-medium">Save PNG</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition-all cursor-pointer outline-none focus:outline-none"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>

                  {shareToast && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-center text-xs font-semibold text-emerald-400 animate-fadeIn">
                      {shareToast}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
