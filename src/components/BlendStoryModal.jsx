import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Download, Link2, Check, X, Share2, RotateCw } from "lucide-react";
import { exportFusionStory } from "../utils/exportFusionStory";

const OBVIOUSLY_STACK =
  '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif';
const UNBOUNDED_STACK = "'Unbounded', sans-serif";

const FALLBACK_STILL =
  "https://image.tmdb.org/t/p/w1280/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg";

function BlendStoryPreview({
  matchPct,
  userAName,
  userBName,
  userAAvatar,
  userBAvatar,
  sharedCount,
  sharedTitle,
  stillUrl,
  formatLine,
}) {
  const aShort = String(userAName || "You").split(" ")[0];
  const bShort = String(userBName || "Friend").split(" ")[0];
  const footerText = [formatLine, "35MM.SOCIAL"].filter(Boolean).join(" · ");

  return (
    <div
      className="relative aspect-[9/16] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#08080A] text-[#F5F3EF] shadow-2xl select-none"
      style={{
        fontFamily:
          "'Helvetica Neue', -apple-system, BlinkMacSystemFont, Inter, sans-serif",
      }}
    >
      {/* Subtle ambient crimson radial glow behind blended PFPs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[-10%] top-[6%] h-44 w-44 rounded-full blur-2xl"
        style={{
          background:
            "radial-gradient(circle, rgba(225,29,72,0.28) 0%, rgba(225,29,72,0) 72%)",
        }}
      />

      {/* Fine 35mm darkroom grain overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 opacity-[0.04] mix-blend-screen"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.6) 0.5px, transparent 0.5px)",
          backgroundSize: "3px 3px",
        }}
      />

      {/* Right-Bleeding Real Movie Still (left: 24%, flush right: 0) */}
      <div className="pointer-events-none absolute left-[24%] right-0 top-[31%] h-[36%] overflow-hidden">
        <img
          src={stillUrl || FALLBACK_STILL}
          alt={sharedTitle || "Shared frame"}
          className="h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        {/* Soft left vignette blending into #08080A */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-[#08080A] via-[#08080A]/55 to-transparent"
        />
        {/* Top & bottom vignettes */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-[#08080A] to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#08080A] to-transparent"
        />
      </div>

      {/* Foreground Content locked strictly to 10% left margin */}
      <div className="relative z-10 flex h-full flex-col justify-between py-[8%] pl-[10%] pr-[8%]">
        {/* Top Block: 35MM Lettermark + Blended Users */}
        <div className="space-y-4">
          {/* Exact 35MM lettermark matching navbar logo */}
          <div className="leading-tight">
            <div
              className="text-sm font-black italic tracking-[0.02em] text-[#F5F3EF]"
              style={{ fontFamily: OBVIOUSLY_STACK }}
            >
              35MM
            </div>
            <div className="mt-0.5 font-space-mono text-[7px] font-bold tracking-[0.16em] text-white/50">
              2K26 / TASTE FUSION
            </div>
          </div>

          {/* Blended Users Row (Spotify-Blend inspired) */}
          <div className="flex items-center gap-2.5 pt-1">
            <div className="flex items-center shrink-0">
              <img
                src={userAAvatar}
                alt={aShort}
                className="h-7 w-7 rounded-full object-cover ring-2 ring-[#e11d48]/80 shadow-xs"
              />
              <img
                src={userBAvatar}
                alt={bShort}
                className="-ml-2.5 h-7 w-7 rounded-full object-cover ring-2 ring-white/85 shadow-xs"
              />
            </div>

            <div className="min-w-0 leading-tight">
              <div className="truncate text-xs font-bold tracking-tight text-[#F5F3EF]">
                {aShort} × {bShort}
              </div>
              {Number(sharedCount) > 0 && (
                <div className="font-space-mono text-[7px] font-bold tracking-wider text-white/50 tabular-nums">
                  {sharedCount} SHARED
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Hero Lockup */}
        <div className="space-y-2.5">
          {Number(sharedCount) > 0 && sharedTitle && (
            <div className="space-y-0.5">
              <div className="font-space-mono text-[7px] font-bold uppercase tracking-[0.14em] text-white/50">
                BROUGHT TOGETHER BY
              </div>
              <div className="truncate text-xs font-bold tracking-tight text-white">
                {sharedTitle}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-baseline gap-2 leading-none">
            <span
              className="text-[40px] font-bold tracking-[-0.03em] tabular-nums leading-none text-[#F5F3EF]"
              style={{ fontFamily: UNBOUNDED_STACK }}
            >
              {matchPct}%
            </span>
            <span className="font-space-mono text-[8px] font-bold uppercase tracking-[0.14em] text-[#e11d48]">
              TASTE MATCH
            </span>
          </div>

          <div className="border-t border-white/[0.12] pt-2 font-space-mono text-[7px] font-bold tracking-wider text-white/50 tabular-nums truncate">
            {footerText}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BlendStoryModal({
  open,
  onClose,
  matchPct,
  userAName,
  userBName,
  userAAvatar,
  userBAvatar,
  shareHandle = "",
  sharedCount = 0,
  sharedStills = [],
  topSharedTitle = "",
  formatLine = "",
}) {
  const [frameIdx, setFrameIdx] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareToast, setShareToast] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const stillsPool = Array.isArray(sharedStills) ? sharedStills : [];
  const activeStill =
    stillsPool.length > 0 ? stillsPool[frameIdx % stillsPool.length] : null;
  const activeStillUrl =
    activeStill?.backdrop || activeStill?.poster || FALLBACK_STILL;
  const activeTitle =
    Number(sharedCount) > 0
      ? activeStill?.title || topSharedTitle
      : "";

  const handleCycleFrame = () => {
    if (stillsPool.length <= 1) return;
    setFrameIdx((prev) => (prev + 1) % stillsPool.length);
  };

  const handleSavePng = async () => {
    if (isExporting || isSharing) return;
    setIsExporting(true);
    try {
      await exportFusionStory({
        matchPct,
        userAName,
        userBName,
        userAAvatar,
        userBAvatar,
        sharedCount,
        sharedTitle: activeTitle,
        stillUrl: activeStillUrl,
        formatLine,
        mode: "download",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareStory = async () => {
    if (isExporting || isSharing) return;
    setIsSharing(true);
    try {
      const res = await exportFusionStory({
        matchPct,
        userAName,
        userBName,
        userAAvatar,
        userBAvatar,
        sharedCount,
        sharedTitle: activeTitle,
        stillUrl: activeStillUrl,
        formatLine,
        mode: "share",
        title: "35mm Story",
      });
      if (res?.method === "download") {
        setShareToast("Saved 1080×1920 PNG — ready for Instagram Story");
        setTimeout(() => setShareToast(null), 4000);
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyLink = async () => {
    const slug = String(shareHandle || "").replace(/^@/, "").trim();
    const url =
      typeof window !== "undefined"
        ? slug
          ? `${window.location.origin}/fusion/${encodeURIComponent(slug)}`
          : `${window.location.origin}/fusion`
        : "https://35mm.social";
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // Ignore clipboard permission errors
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return createPortal(
    <div
      data-lenis-prevent
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-md overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative my-auto w-full max-w-sm md:max-w-2xl rounded-3xl border border-white/10 bg-[#0F0D11] p-4 sm:p-6 text-white shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white">
              <Share2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">
                Share Blend Story
              </h3>
              <p className="font-space-mono text-[10px] text-white/50">
                9:16 · 1080×1920 PNG
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 hover:text-white transition-all cursor-pointer outline-none"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2-Column Desktop / Stacked Mobile */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          {/* Live Scaled 9:16 Preview */}
          <div className="md:col-span-6 flex justify-center w-full">
            <div className="w-full max-w-[220px] sm:max-w-[245px] md:max-w-[265px]">
              <BlendStoryPreview
                matchPct={matchPct}
                userAName={userAName}
                userBName={userBName}
                userAAvatar={userAAvatar}
                userBAvatar={userBAvatar}
                sharedCount={sharedCount}
                sharedTitle={activeTitle}
                stillUrl={activeStillUrl}
                formatLine={formatLine}
              />
            </div>
          </div>

          {/* Minimal Controls: ↻ Frame | Save PNG | Icon-Only Copy Link */}
          <div className="md:col-span-6 flex flex-col justify-between space-y-4">
            <div className="space-y-1.5">
              <span className="font-space-mono text-[10px] font-bold uppercase tracking-wider text-white/40">
                Frame Still
              </span>
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <span className="truncate text-xs font-medium text-white/85">
                  {activeStill?.title || topSharedTitle || "Shared Still"}
                </span>
                <button
                  type="button"
                  onClick={handleCycleFrame}
                  disabled={stillsPool.length <= 1}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 font-space-mono text-[11px] font-bold text-white hover:bg-white/20 active:scale-95 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-default outline-none"
                >
                  <RotateCw className="h-3 w-3" />
                  <span>Frame</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleShareStory}
                disabled={isSharing || isExporting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-400/35 bg-gradient-to-b from-[#e11d48] to-[#be123c] py-3 px-4 text-xs font-bold text-white shadow-[0_0_24px_-4px_rgba(225,29,72,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50 outline-none"
              >
                {isSharing ? (
                  <>
                    <RotateCw className="h-4 w-4 animate-spin shrink-0" />
                    <span>Preparing Story...</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4 shrink-0" />
                    <span>Share Story</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSavePng}
                  disabled={isExporting || isSharing}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-2.5 px-4 text-xs font-semibold text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer disabled:opacity-50 outline-none"
                >
                  {isExporting ? (
                    <>
                      <RotateCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                      <span>Rendering...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>Save PNG</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  aria-label="Copy link"
                  title={copiedLink ? "Copied ✓" : "Copy link"}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/5 text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer outline-none"
                >
                  {copiedLink ? (
                    <Check className="h-4 w-4 text-[#fb7185]" />
                  ) : (
                    <Link2 className="h-4 w-4" />
                  )}
                </button>
              </div>

              {copiedLink && (
                <div className="text-center font-space-mono text-[10px] font-bold text-[#fb7185]">
                  Copied ✓
                </div>
              )}

              {shareToast && (
                <div className="rounded-xl border border-rose-400/25 bg-[#e11d48]/15 p-2.5 text-center text-[11px] font-semibold text-[#fb7185]">
                  {shareToast}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
