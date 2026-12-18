import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Download,
  Link2,
  Check,
  Dna,
  Film,
  Flame,
  RotateCw,
  X,
  Share2,
  ChevronDown,
  Lock,
} from "lucide-react";
import {
  getWrapData,
  getWrapPrivacy,
  setWrapPrivacy,
} from "../services/wrapService";
import { subscribeLibrary } from "../services/libraryStore";
import { MONTH_SHORT } from "../utils/completionDate";
import { updateProfile, subscribeSocial } from "../services/socialService";
import { exportWrapStory } from "../utils/exportWrapStory";
import { openMediaDetail } from "../services/mediaDetails";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import SegmentedTabs from "../components/SegmentedTabs";
import CinemaLoader from "../components/CinemaLoader";

const TEMPLATES = [
  { id: "collage", label: "Collage" },
  { id: "dusk", label: "Dusk" },
  { id: "archive", label: "Archive" },
];

function getCollageColumns(count) {
  if (count <= 9) return 3;
  if (count <= 16) return 4;
  if (count <= 30) return 5;
  return 6;
}

function getWrapItemKey(item) {
  return String(item?.id || item?.mediaKey || item?.title || "");
}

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

const OBVIOUSLY_STACK =
  '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif';
const SANS_STACK =
  "'Helvetica Neue', -apple-system, BlinkMacSystemFont, Inter, sans-serif";

function StoryPreviewCard({
  wrapData,
  activeTheme,
  gridSize,
  selectedPosters,
  collagePosters = [],
  storyTitleCount = null,
  monthNum,
  periodYear,
  userHandle,
  className = "",
}) {
  const shortYear = String(periodYear).slice(-2);
  const monthly = wrapData.periodType === "monthly";
  const collagePeriodText = monthly ? `${MONTH_SHORT[wrapData.month - 1].toUpperCase()} ${periodYear}` : String(periodYear);
  const isCollage = activeTheme === "collage";
  const collageItems = collagePosters.slice(0, 60);
  const collageCols = getCollageColumns(collageItems.length);
  const collageRows = Math.max(1, Math.ceil(collageItems.length / collageCols));
  const collageAspectRatio = (collageRows * 1.5) / collageCols;
  const collageWidthPct =
    collageAspectRatio > 1.38
      ? Math.max(46, Math.min(100, Math.round((1.38 / collageAspectRatio) * 100)))
      : 100;

  return (
    <div
      className={`aspect-[9/16] w-full rounded-2xl overflow-hidden shadow-2xl ${
        isCollage ? "px-[5%] pt-[5.5%] pb-[5%]" : "px-[8%] py-[6.5%]"
      } flex flex-col justify-between border border-white/10 transition-all duration-200 select-none relative bg-[#08080A] text-[#F4F2EE] ${className}`}
      style={{ fontFamily: SANS_STACK }}
    >
      {/* Wandering Dusk Ambient Backdrop */}
      {activeTheme === "dusk" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {sanitizeImageUrl(selectedPosters[0]?.poster) && (
            <img
              src={sanitizeImageUrl(selectedPosters[0].poster)}
              alt=""
              className="h-full w-full object-cover opacity-22 blur-md scale-110"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#240B1A]/88 via-[#11080E]/92 to-[#08080A]/98" />
        </div>
      )}

      {/* TEMPLATE 1: ARCHIVE GRID (Subtle Viewfinder Frame + Crimson Display) */}
      {activeTheme === "archive" && (
        <>
          {/* Ultra-subtle 1px viewfinder framing hairlines aligned to 8% margins (never crossing poster faces) */}
          <div className="pointer-events-none absolute inset-x-[8%] top-[22%] border-b border-white/[0.12]" />
          <div className="pointer-events-none absolute inset-x-[8%] bottom-[19%] border-b border-white/[0.12]" />
          <div className="pointer-events-none absolute inset-y-[6.5%] left-[8%] border-l border-white/[0.08]" />
          <div className="pointer-events-none absolute inset-y-[6.5%] right-[8%] border-r border-white/[0.08]" />

          {/* Header */}
          <div className="relative z-10">
            <div className="flex items-baseline gap-1.5 leading-tight">
              <span className="font-semibold text-sm tracking-tight text-[#FB7185]">
                Amidst the
              </span>
              <span
                className="text-sm font-black italic tracking-tight text-[#F4F2EE]"
                style={{ fontFamily: OBVIOUSLY_STACK }}
              >
                {periodYear}
              </span>
            </div>
            <h3 className="font-bold text-lg tracking-tight uppercase text-[#F4F2EE] leading-tight mt-0.5">
              {wrapData?.periodType === "monthly" ? `${wrapData.monthName} Archive.` : "Frames That Stayed."}
            </h3>
            <div className="flex items-center justify-between text-[7.5px] font-space-mono tabular-nums text-[#F4F2EE]/60 mt-1.5 uppercase">
              <span>{monthly ? `${monthNum}/${shortYear}` : periodYear} · {userHandle}</span>
              <span
                className="text-[#E11D48] font-black italic tracking-[0.02em] text-[8.5px]"
                style={{ fontFamily: OBVIOUSLY_STACK }}
              >
                → 35MM
              </span>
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
                className="aspect-[2/3] w-full rounded-md overflow-hidden bg-black/40 shadow-xs border border-white/[0.12] relative"
              >
                <img
                  src={
                    sanitizeImageUrl(t?.poster) ||
                    "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80"
                  }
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
          <div className="relative z-10 pt-2 border-t border-white/[0.12] space-y-1">
            <div className="text-[8.5px] font-space-mono font-bold uppercase tracking-wide tabular-nums text-[#F4F2EE] truncate">
              {wrapData?.totalLogged} TITLES · {wrapData?.estimatedHours}H · {wrapData?.topGenre}
            </div>
            <p className="text-[8px] text-[#F4F2EE]/60 truncate">
              “{wrapData?.highlightNote}”
            </p>
            <div className="flex items-center justify-between text-[7px] font-space-mono tabular-nums text-[#F4F2EE]/45 uppercase pt-0.5">
              <span className="flex items-center gap-1">
                <span className="font-black italic text-[#F4F2EE]/75" style={{ fontFamily: OBVIOUSLY_STACK }}>
                  35MM
                </span>
                <span>· PERSONAL ARCHIVE</span>
              </span>
              <span>35MM.SOCIAL</span>
            </div>
          </div>
        </>
      )}

      {/* TEMPLATE 2: WANDERING DUSK (Atmospheric Backdrop + Crimson/Neutral Sans) */}
      {activeTheme === "dusk" && (
        <>
          {/* Header */}
          <div className="relative z-10 flex items-start justify-between">
            <div>
              <div className="text-[10px] font-space-mono uppercase tracking-[0.18em] text-[#FB7185] font-bold leading-none">
                THE
              </div>
              <h3
                className="text-xl font-black tracking-tight text-[#F4F2EE] leading-none mt-1 lowercase"
                style={{
                  fontFamily: wrapData?.periodType === "monthly" ? SANS_STACK : OBVIOUSLY_STACK,
                }}
              >
                {wrapData?.periodType === "monthly" ? wrapData.monthName.toLowerCase() : periodYear}
              </h3>
              <span className="font-bold text-xl tracking-tight text-[#F4F2EE]/80 leading-none lowercase block">
                archive.
              </span>
            </div>
            <div className="text-right font-space-mono tabular-nums">
              <div
                className="text-xs font-black italic text-[#F4F2EE]/90"
                style={{ fontFamily: OBVIOUSLY_STACK }}
              >
                {periodYear}
              </div>
              <div className="text-[7.5px] text-[#FB7185] mt-0.5 font-bold">
                → 35MM
              </div>
            </div>
          </div>

          {/* Floating Rounded Mosaic */}
          <div
            className={`my-auto grid gap-1.5 relative z-10 p-1.5 rounded-xl bg-black/30 backdrop-blur-xs border border-white/[0.12] ${
              gridSize === 4 ? "grid-cols-2" : "grid-cols-3"
            }`}
          >
            {selectedPosters.map((t, idx) => (
              <div
                key={`story-dusk-${idx}`}
                className="aspect-[2/3] w-full rounded-md overflow-hidden bg-black/40 shadow-xs border border-white/10 relative"
              >
                <img
                  src={
                    sanitizeImageUrl(t?.poster) ||
                    "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80"
                  }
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
          <div className="relative z-10 pt-2 space-y-1">
            <div className="text-[8px] font-space-mono tabular-nums font-bold text-[#FB7185] uppercase">
              {monthly ? `${monthNum} / ${periodYear}` : periodYear}
            </div>
            <p className="text-[9px] text-[#F4F2EE]/90 leading-snug line-clamp-2">
              “{wrapData?.totalLogged} stories watched & read, led by {wrapData?.topGenre?.toLowerCase()}.”
            </p>
            <div className="flex items-center justify-between text-[7px] font-space-mono tabular-nums text-[#F4F2EE]/55 uppercase pt-0.5">
              <span>by {userHandle}</span>
              <span className="font-black italic text-[#F4F2EE]/75" style={{ fontFamily: OBVIOUSLY_STACK }}>
                35MM.SOCIAL
              </span>
            </div>
          </div>
        </>
      )}

      {/* TEMPLATE 3: FULL-ARCHIVE COLLAGE (Tight Dynamic Poster Wall + Signature Wrap Lockup) */}
      {activeTheme === "collage" && (
        <>
          {/* Subtle fine 35mm grain sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.04] bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:3px_3px]"
          />

          {/* Upper ~74% — Dynamic Tight Poster Wall */}
          <div className="relative h-[74%] w-full flex items-center justify-center overflow-hidden">
            <div
              className="grid gap-[4px] mx-auto"
              style={{
                width: `${collageWidthPct}%`,
                gridTemplateColumns: `repeat(${collageCols}, minmax(0, 1fr))`,
              }}
            >
              {collageItems.map((t, idx) => (
                <div
                  key={`story-collage-${idx}`}
                  className="aspect-[2/3] w-full rounded-[3px] overflow-hidden bg-[#121014] border border-white/[0.08] relative"
                >
                  <img
                    src={
                      sanitizeImageUrl(t?.poster) ||
                      "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80"
                    }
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
            {/* Bottom fade melting cleanly into obsidian lockup zone */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#08080A] via-[#08080A]/75 to-transparent"
            />
          </div>

          {/* Lower ~26% — Signature Wrap Typography Lockup */}
          <div className="relative z-10 h-[26%] flex flex-col items-center justify-center text-center pt-1">
            <div className="inline-flex items-baseline justify-center leading-none">
              <span
                className={`${
                  wrapData?.periodType === "monthly" ? "text-[22px]" : "text-[34px]"
                } font-black italic tracking-tight leading-none text-[#F5F3EF]`}
                style={{
                  fontFamily: OBVIOUSLY_STACK,
                  textShadow: "0 0 18px rgba(225, 29, 72, 0.22)",
                }}
              >
                {collagePeriodText}
              </span>
              <span
                className={`${
                  wrapData?.periodType === "monthly" ? "text-[24px] -ml-2" : "text-[32px] -ml-2.5"
                } italic text-[#e11d48] leading-none inline-block -mt-1`}
                style={{ fontFamily: "'Pinyon Script', cursive" }}
              >
                Wrap
              </span>
            </div>

            <div className="mt-1.5 text-[7px] font-space-mono tabular-nums tracking-[0.09em] text-[#F5F3EF]/60 uppercase truncate max-w-full">
              {storyTitleCount ?? wrapData?.totalLogged ?? 0} TITLES · {wrapData?.estimatedHours || 0}H · {userHandle} · 35MM.SOCIAL
            </div>
          </div>
        </>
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
  const [now] = useState(() => new Date());
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const [periodType, setPeriodType] = useState(() => new URLSearchParams(window.location.search).get("period") === "yearly" ? "yearly" : "monthly");
  const [selectedYear, setSelectedYear] = useState(() => {
    const year = Number(new URLSearchParams(window.location.search).get("year"));
    return year >= 1000 && year <= currentYear && Number.isInteger(year) ? year : currentYear;
  });
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const month = Number(new URLSearchParams(window.location.search).get("month"));
    const limit = selectedYear === currentYear ? currentMonth : 12;
    return month >= 1 && month <= limit && Number.isInteger(month) ? month : currentMonth;
  });
  const periodKey = JSON.stringify([userId, periodType, selectedYear, selectedMonth]);
  const [result, setResult] = useState(null);
  const wrapData = result?.key === periodKey ? result.data : null;
  const loadFailed = result?.key === periodKey && result.error;
  const [retry, setRetry] = useState(0);

  // Story Studio Customizer State
  const [activeTheme, setActiveTheme] = useState("collage"); // 'collage' | 'dusk' | 'archive'
  const [gridSize, setGridSize] = useState(9); // 4 | 6 | 9
  const [selectedTitleIds, setSelectedTitleIds] = useState([]);
  const [excludedIds, setExcludedIds] = useState(() => new Set());
  const [isPublic, setIsPublic] = useState(() => getWrapPrivacy());
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [shareToast, setShareToast] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showSplitMenu, setShowSplitMenu] = useState(false);
  const splitMenuRef = useRef(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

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

  const lastPeriodKeyRef = useRef("");

  // Load wrap data
  useEffect(() => {
    let active = true;
    let request = 0;
    const loadWrap = () => {
      const id = ++request;
      getWrapData({
        userId,
        periodType,
        year: selectedYear,
        month: selectedMonth,
      })
        .then((data) => {
          if (active && request === id) {
            setResult({ key: periodKey, userId, data });
            if (data?.isOwn) {
              setIsPublic(Boolean(data.isPublic));
            }
            const topList = data.allTitles || data.topTitles || [];
            if (lastPeriodKeyRef.current !== periodKey) {
              lastPeriodKeyRef.current = periodKey;
              setSelectedTitleIds(topList.slice(0, 9).map(getWrapItemKey));
              setExcludedIds(new Set());
            }
          }
        })
        .catch((err) => {
          if (active && request === id) {
            console.warn("Failed to load wrap data:", err);
            setResult({ key: periodKey, error: true });
          }
        });
    };

    loadWrap();
    const unsubSocial = subscribeSocial(loadWrap);
    const unsubLibrary = subscribeLibrary(loadWrap);

    return () => {
      active = false;
      unsubSocial();
      unsubLibrary();
    };
  }, [periodKey, userId, periodType, selectedYear, selectedMonth, retry]);

  const handleTogglePrivacy = (e) => {
    const nextVal = e.target.checked;
    setIsPublic(nextVal);
    setWrapPrivacy(nextVal);
    updateProfile({ wrapPublic: nextVal }).catch(() => {});
  };

  const allPeriodTitles = useMemo(
    () => wrapData?.allTitles || wrapData?.topTitles || [],
    [wrapData]
  );

  const collagePosters = useMemo(
    () =>
      allPeriodTitles
        .filter((item) => !excludedIds.has(getWrapItemKey(item)))
        .slice(0, 60),
    [allPeriodTitles, excludedIds]
  );

  // Curated titles active in 4|6|9 grid Story (Archive & Dusk) — never backfills intentionally deselected cards
  const selectedPosters = useMemo(() => {
    if (allPeriodTitles.length === 0) return [];
    const activeSet = new Set(selectedTitleIds.slice(0, gridSize));
    return allPeriodTitles.filter((item) => activeSet.has(getWrapItemKey(item))).slice(0, gridSize);
  }, [allPeriodTitles, selectedTitleIds, gridSize]);

  const handleGridSizeChange = (nextSize) => {
    setSelectedTitleIds((prev) => {
      const currentDefaultCap = Math.min(gridSize, allPeriodTitles.length);
      const nextCap = Math.min(nextSize, allPeriodTitles.length);
      if (prev.length > nextCap) {
        return prev.slice(0, nextCap);
      }
      if (prev.length === currentDefaultCap && nextCap > prev.length) {
        const existing = new Set(prev);
        const extras = allPeriodTitles
          .map(getWrapItemKey)
          .filter((k) => !existing.has(k))
          .slice(0, nextCap - prev.length);
        return [...prev, ...extras];
      }
      return prev;
    });
    setGridSize(nextSize);
  };

  const handleToggleTitle = (item) => {
    const key = getWrapItemKey(item);
    if (!key) return;

    if (activeTheme === "collage") {
      setExcludedIds((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          const remainingCount = allPeriodTitles.filter(
            (it) => !next.has(getWrapItemKey(it))
          ).length;
          if (remainingCount <= 1) return prev;
          next.add(key);
        }
        return next;
      });
      return;
    }

    setSelectedTitleIds((prev) => {
      const active = prev.slice(0, gridSize);
      if (active.includes(key)) {
        if (active.length <= 1) return active;
        return active.filter((id) => id !== key);
      }
      if (active.length >= gridSize) {
        return [...active.slice(1), key];
      }
      return [...active, key];
    });
  };

  const handleResetSelection = () => {
    if (activeTheme === "collage") {
      setExcludedIds(new Set());
    } else {
      setSelectedTitleIds(allPeriodTitles.slice(0, gridSize).map(getWrapItemKey));
    }
  };

  const collageTitleCount =
    activeTheme === "collage" && excludedIds.size > 0 ? collagePosters.length : null;

  const handleExportPNG = async () => {
    if (!wrapData || isExporting || wrapData.totalLogged === 0) return;
    setIsExporting(true);
    try {
      await exportWrapStory({
        wrapData,
        selectedTitles: activeTheme === "collage" ? collagePosters : selectedPosters,
        template: activeTheme,
        gridSize,
        storyTitleCount: collageTitleCount,
        showRating: false,
        mode: "download",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareStory = async () => {
    if (!wrapData || isExporting || isSharing || wrapData.totalLogged === 0) return;
    setIsSharing(true);
    try {
      const res = await exportWrapStory({
        wrapData,
        selectedTitles: activeTheme === "collage" ? collagePosters : selectedPosters,
        template: activeTheme,
        gridSize,
        storyTitleCount: collageTitleCount,
        showRating: false,
        mode: "share",
        title: "35mm Story",
      });

      if (res?.method === "download") {
        setShareToast("Saved 1080×1920 PNG — ready for Instagram Story");
        setTimeout(() => setShareToast(null), 4000);
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.warn("Share failed:", err);
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyLink = () => {
    if (typeof window !== "undefined") {
      const slug = wrapData?.user?.handle?.replace(/^@/, "").trim();
      const url = slug
        ? `${window.location.origin}/wrap/${encodeURIComponent(slug)}`
        : `${window.location.origin}/wrap`;
      navigator.clipboard?.writeText(`${url}?period=${periodType}&year=${selectedYear}&month=${selectedMonth}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  const isOwnWrap = !userId || wrapData?.isOwn;
  const isLockedWrap = Boolean(!isOwnWrap && wrapData && (wrapData.isPublic === false || wrapData.isLockedPrivate || wrapData.isHiddenWrap));
  const isEmptyWrap = Boolean(wrapData && !isLockedWrap && Number(wrapData.totalLogged || 0) === 0);
  const canShareStory = Boolean(isOwnWrap && wrapData && !isEmptyWrap && !isLockedWrap);
  const periodYear = selectedYear;
  const monthNum = String(selectedMonth).padStart(2, "0");
  const userHandle = wrapData?.user?.handle || "@curator";

  const backButton = (
    <button
      type="button"
      onClick={onBack || (() => onNavigate?.("Profile"))}
      aria-label="Go back"
      title="Back"
      className="h-[34px] w-[34px] shrink-0 rounded-full border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] flex items-center justify-center transition-all active:scale-95 outline-none focus:outline-none cursor-pointer"
    >
      <ArrowLeft className="h-4 w-4" />
    </button>
  );

  const shareSplitButton = isOwnWrap ? (
    <div
      ref={splitMenuRef}
      className={`relative inline-flex shrink-0 items-stretch rounded-full border border-rose-400/35 bg-gradient-to-b from-[#e11d48] to-[#be123c] text-white shadow-[0_0_24px_-4px_rgba(225,29,72,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all ${
        canShareStory ? "hover:brightness-105 active:scale-[0.99]" : "opacity-45 pointer-events-none"
      }`}
    >
      <button
        type="button"
        disabled={!canShareStory}
        onClick={() => {
          if (canShareStory) setShowStoryModal(true);
        }}
        className="inline-flex items-center gap-1.5 pl-3.5 pr-2 py-1.5 text-xs font-bold text-white outline-none focus:outline-none cursor-pointer disabled:cursor-not-allowed"
      >
        <Share2 className="h-3.5 w-3.5" />
        <span>Share Story</span>
      </button>

      <div className="w-[1px] my-1 bg-white/20" />

      <button
        type="button"
        disabled={!canShareStory}
        onClick={() => {
          if (canShareStory) setShowSplitMenu((v) => !v);
        }}
        aria-label="More share options"
        aria-expanded={showSplitMenu}
        className="inline-flex items-center justify-center pl-1.5 pr-2.5 py-1.5 text-xs font-bold text-white/90 hover:text-white outline-none focus:outline-none cursor-pointer disabled:cursor-not-allowed"
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${showSplitMenu ? "rotate-180" : ""}`} />
      </button>

      {showSplitMenu && canShareStory && (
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
                <Check className="h-3.5 w-3.5 text-[var(--mv-accent-deep)] shrink-0" />
                <span className="text-[var(--mv-accent-deep)] font-semibold">Link Copied!</span>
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
  ) : null;

  const years = [...new Set([currentYear, currentYear - 1, selectedYear,
    ...(result?.userId === userId ? result?.data?.loggedYears || [] : []),
  ])].filter((year) => year <= currentYear).sort((a, b) => b - a);
  const periodControls = (
    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
      <SegmentedTabs
        options={[
          { id: "monthly", label: "Monthly" },
          { id: "yearly", label: "Yearly" },
        ]}
        value={periodType}
        onChange={setPeriodType}
        size="sm"
        ariaLabel="Period Switcher"
      />

      {periodType === "monthly" ? (
        <select
          value={`${selectedYear}-${selectedMonth}`}
          onChange={(e) => {
            const [year, month] = e.target.value.split("-").map(Number);
            setSelectedYear(year);
            setSelectedMonth(month);
          }}
          aria-label="Select Month"
          className="rounded-full border border-black/10 dark:border-white/10 bg-transparent px-2.5 sm:px-3 py-1 text-xs font-semibold text-[var(--mv-text)] outline-none focus:outline-none cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
        >
          {years.flatMap((year) => MONTH_SHORT.slice(0, year === currentYear ? currentMonth : 12)
            .map((label, i) => <option key={`${year}-${i + 1}`} value={`${year}-${i + 1}`}>{label} {year}</option>).reverse())}
        </select>
      ) : (
        <select
          value={selectedYear}
          onChange={(e) => {
            const year = Number(e.target.value);
            setSelectedYear(year);
            if (year === currentYear) setSelectedMonth(Math.min(selectedMonth, currentMonth));
          }}
          aria-label="Select Year"
          className="rounded-full border border-black/10 dark:border-white/10 bg-transparent px-2.5 sm:px-3 py-1 text-xs font-semibold text-[var(--mv-text)] outline-none focus:outline-none cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
        >
          {years.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
      )}
    </div>
  );

  const privacyToggle = (labelText) =>
    isOwnWrap ? (
      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[var(--mv-muted)] hover:text-[var(--mv-text)] select-none shrink-0">
        <input
          type="checkbox"
          checked={isPublic}
          onChange={handleTogglePrivacy}
          className="sr-only peer"
        />
        <div className="w-8 h-4 bg-black/20 dark:bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[var(--mv-accent)] relative" />
        <span>{labelText}</span>
      </label>
    ) : null;

  const archivedPeriodTitle = periodType === "monthly"
    ? `Archived in ${MONTH_SHORT[selectedMonth - 1].toUpperCase()} ${periodYear}`
    : `Archived in ${periodYear}`;

  return (
    <div className="space-y-6 sm:space-y-8 font-sans text-[var(--mv-text)] select-none px-1 sm:px-0 pb-32 md:pb-12 w-full max-w-full overflow-x-clip">
      {/* 1. Top Bar (2 tight balanced rows on mobile, single row on desktop) */}
      {isDesktop ? (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 pr-1">
          {backButton}
          <div className="flex flex-wrap items-center justify-end gap-2.5 min-w-0 max-w-full">
            {shareSplitButton}
            {periodControls}
            <div className="ml-0.5">{privacyToggle("Show on Profile")}</div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 pb-1">
          <div className="flex items-center justify-between gap-2">
            {backButton}
            {shareSplitButton}
          </div>
          <div className="flex items-center justify-between gap-2">
            {periodControls}
            {privacyToggle("Public")}
          </div>
        </div>
      )}

      {/* Loading State */}
      {!loadFailed && !wrapData && <CinemaLoader context="wrap" />}

      {loadFailed && <div role="alert" className="py-12 text-center">
        <p>Wrap Studio couldn’t load this period.</p>
        <button type="button" className="mt-3 underline" onClick={() => { setResult(null); setRetry((n) => n + 1); }}>Try again</button>
      </div>}

      {/* 2. Locked Private Wrap State */}
      {wrapData && isLockedWrap && (
        <section className="py-16 sm:py-20 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] backdrop-blur-md">
            <Lock className="h-5 w-5 text-[var(--mv-text)]" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[var(--mv-text)]">
            {wrapData.isLockedPrivate ? "This account is private" : "This Wrap is private"}
          </h2>
          <p className="mx-auto mt-1 max-w-xs text-xs text-[var(--mv-muted)]">
            {wrapData.isLockedPrivate
              ? `Follow ${userHandle} to view their Wrap and logged archive.`
              : `${wrapData.user?.name || userHandle} has set their Wrap to private.`}
          </p>
          <button
            type="button"
            onClick={onBack || (() => onNavigate?.("Friends"))}
            className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 px-4 py-1.5 text-xs font-semibold text-[var(--mv-text)] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Go back</span>
          </button>
        </section>
      )}

      {/* 2b. Empty Unlocked Wrap State */}
      {wrapData && isEmptyWrap && (
        <section className="py-16 sm:py-20 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] backdrop-blur-md">
            <Film className="h-5 w-5 text-[var(--mv-accent-deep)]" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[var(--mv-text)]">
            No completed titles in this period
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--mv-muted)]">
            {isOwnWrap
              ? `No completed logs found for ${wrapData.periodLabel}. Add a completion date to a finished title to include it here.`
              : `${wrapData.user?.name || userHandle} hasn't logged any titles for ${wrapData.periodLabel} yet.`}
          </p>
          {isOwnWrap && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("My Library")}
              className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 px-4 py-2 text-xs font-semibold shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
            >
              <span>Go to Library</span>
            </button>
          )}
        </section>
      )}

      {/* 2c. Main 2-Column Studio Grid */}
      {wrapData && !isLockedWrap && !isEmptyWrap && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column (lg:col-span-7) — Editorial Summary */}
          <section className="lg:col-span-7 space-y-8">
            {/* Header Titles */}
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                {periodType === "monthly" ? "Monthly Overview" : "35MM Archive"}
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

            {/* Typographic 3-Column Swiss Stat Strip (open canvas) */}
            <div className="grid grid-cols-3 gap-3 sm:gap-6 py-4 text-left">
              <div className="space-y-1">
                <span className="text-3xl sm:text-4xl font-bold tracking-[-0.04em] leading-[0.95] tabular-nums text-[var(--mv-text)]">
                  {wrapData.totalLogged}
                </span>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)] whitespace-nowrap">
                  Archived
                </p>
              </div>

              <div className="space-y-1 pl-2 sm:pl-4">
                <span className="text-3xl sm:text-4xl font-bold tracking-[-0.04em] leading-[0.95] tabular-nums text-[var(--mv-text)]">
                  {wrapData.estimatedHours}h
                </span>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)] whitespace-nowrap">
                  Screen Time
                </p>
              </div>

              <div className="space-y-1 pl-2 sm:pl-4">
                <span className="text-2xl sm:text-3xl font-bold tracking-[-0.04em] leading-[0.95] text-[var(--mv-text)] truncate block">
                  {wrapData.topGenre}
                </span>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)] whitespace-nowrap">
                  Signature
                </p>
              </div>
            </div>

            {/* Archived Period Grid & Story Curate Shelf */}
            {(() => {
              const isCollageTheme = activeTheme === "collage";
              const storyActiveCount = isCollageTheme
                ? collagePosters.length
                : selectedPosters.length;
              const storyCapCount = isCollageTheme
                ? Math.min(allPeriodTitles.length, 60)
                : Math.min(gridSize, allPeriodTitles.length);
              const hasDeselected = storyActiveCount < storyCapCount;
              const selectedSet = new Set(selectedPosters.map(getWrapItemKey));

              return (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mv-text)]">
                        {archivedPeriodTitle}
                      </h3>
                      <p className="text-xs text-[var(--mv-muted)]">
                        Tap any title to toggle inclusion in your {isCollageTheme ? "Collage wall" : "Story grid"}.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--mv-muted)] tabular-nums shrink-0">
                      <span>{storyActiveCount} / {storyCapCount} in Story</span>
                      {hasDeselected && (
                        <button
                          type="button"
                          onClick={handleResetSelection}
                          className="font-semibold text-[var(--mv-accent-deep)] hover:opacity-80 transition-opacity cursor-pointer outline-none focus:outline-none"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 sm:gap-3">
                    {allPeriodTitles.map((titleItem, idx) => {
                      const key = getWrapItemKey(titleItem);
                      const isSelected = isCollageTheme
                        ? !excludedIds.has(key) && idx < 60 + excludedIds.size && collagePosters.some((p) => getWrapItemKey(p) === key)
                        : selectedSet.has(key);

                      return (
                        <div
                          key={`top-${key}-${idx}`}
                          onClick={() => handleToggleTitle(titleItem)}
                          className={`group cursor-pointer flex flex-col relative transition-all duration-200 ${
                            isSelected
                              ? "opacity-100"
                              : "opacity-40 hover:opacity-75"
                          }`}
                        >
                          <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#181619] shadow-xs">
                            <img
                              src={
                                sanitizeImageUrl(titleItem.poster) ||
                                "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80"
                              }
                              alt={titleItem.title}
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.src =
                                  "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                              }}
                              className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                            />
                            {isSelected ? (
                              <div className="absolute top-2 left-2 h-5 w-5 rounded-full bg-black/70 backdrop-blur-xs flex items-center justify-center text-white shadow-xs">
                                <Check className="h-3 w-3 stroke-[2.5]" />
                              </div>
                            ) : (
                              <div className="absolute top-2 left-2 h-5 w-5 rounded-full border border-white/55 bg-black/35 backdrop-blur-xs shadow-xs" />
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
              );
            })()}

            {/* Concise 1-Line Highlight Callout */}
            <div className="py-1">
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
                  collagePosters={collagePosters}
                  storyTitleCount={collageTitleCount}
                  monthNum={monthNum}
                  periodYear={periodYear}
                  userHandle={userHandle}
                  className="max-w-[290px] mx-auto"
                />

                {/* ROW 1: TEMPLATES (Single Crisp Segmented Bar) */}
                <div className="w-full max-w-[290px] mx-auto">
                  <SegmentedTabs
                    options={TEMPLATES}
                    value={activeTheme}
                    onChange={setActiveTheme}
                    fullWidth
                    size="sm"
                    ariaLabel="Story Template"
                  />
                </div>

                {/* ROW 2: GRID + ACTIONS */}
                <div className="w-full max-w-[290px] mx-auto flex items-center justify-between gap-2">
                  {/* Left: Compact Grid Pills (4, 6, 9) — hidden when Collage renders full archive */}
                  {activeTheme !== "collage" && (
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10">
                      {[4, 6, 9].map((size) => (
                        <button
                          key={size}
                          type="button"
                          onClick={() => handleGridSizeChange(size)}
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
                  )}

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
                        <Check className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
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
                  <Dna className="h-3.5 w-3.5" />
                  <span>Taste Fusion Comparison</span>
                </div>

                <div className="flex items-center gap-3">
                  <img
                    src={
                      sanitizeImageUrl(wrapData.user?.avatar) ||
                      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80"
                    }
                    alt={wrapData.user?.name}
                    className="h-12 w-12 rounded-full border border-black/10 dark:border-white/10 object-cover shadow-xs"
                  />
                  <div>
                    <h4 className="text-sm font-bold text-[var(--mv-text)]">
                      {wrapData.user?.name}
                    </h4>
                    <p className="text-xs text-[var(--mv-muted)]">
                      {wrapData.user?.handle}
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
      {showStoryModal && canShareStory && typeof document !== "undefined" && createPortal(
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
            <div className="flex items-center justify-between pb-1">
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
                    collagePosters={collagePosters}
                    storyTitleCount={collageTitleCount}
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
                  <SegmentedTabs
                    options={TEMPLATES}
                    value={activeTheme}
                    onChange={setActiveTheme}
                    fullWidth
                    size="sm"
                    ariaLabel="Story Template"
                    containerClassName="border-white/10 bg-white/5"
                  />
                </div>

                {/* Grid Size Selection (dimmed when Collage renders full archive wall) */}
                {activeTheme !== "collage" ? (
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
                          onClick={() => handleGridSizeChange(size)}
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
                ) : (
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-white/60">
                    Full-archive wall active · displaying {collagePosters.length} {collagePosters.length === 1 ? "title" : "titles"}
                  </div>
                )}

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
                          <Check className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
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
                    <div className="rounded-xl border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] p-2.5 text-center text-xs font-semibold text-[var(--mv-accent-deep)] animate-fadeIn">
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
