import { useState, useEffect, useCallback } from "react";
import SmoothScroll from "./SmoothScroll";
import Sidebar from "./sidebar";
import Searchbar from "./Searchbar";
import BrandLogo from "./BrandLogo";
import AppearanceMenu from "./AppearanceMenu";
import Toast from "./Toast";
import MediaDetailDrawer from "./MediaDetailDrawer";
import CinemaSprite from "./CinemaSprite";
import { OPEN_MEDIA_EVENT } from "../services/mediaDetails";

export default function Layout({
  activePage,
  navActivePage = activePage,
  onPageChange,
  onOpenFusion,
  onOpenWrap,
  searchQuery,
  onSearchChange,
  onLogout,
  onViewUser,
  children,
}) {
  const [, setFontKey] = useState("helvetica");
  const [toast, setToast] = useState(null);
  const [activeMediaDetail, setActiveMediaDetail] = useState(null);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const [isDesktopSpriteOpen, setIsDesktopSpriteOpen] = useState(false);
  const [desktopSummonSignal, setDesktopSummonSignal] = useState(0);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleResize = () => {
      const desktop = window.innerWidth >= 768;
      setIsDesktop(desktop);
      if (desktop) {
        setIsMobileChatOpen(false);
      } else {
        setIsDesktopSpriteOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handleOpenMedia = (e) => {
      if (e.detail) {
        setActiveMediaDetail(e.detail);
      }
    };
    const handleGlobalToast = (e) => {
      if (e.detail?.title) {
        setToast({ ...e.detail, id: Date.now() });
      }
    };
    window.addEventListener(OPEN_MEDIA_EVENT, handleOpenMedia);
    window.addEventListener("35mm:toast", handleGlobalToast);
    return () => {
      window.removeEventListener(OPEN_MEDIA_EVENT, handleOpenMedia);
      window.removeEventListener("35mm:toast", handleGlobalToast);
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleDesktopSpriteToggle = useCallback(() => {
    setIsDesktopSpriteOpen((prev) => {
      const next = !prev;
      if (next) {
        setDesktopSummonSignal((s) => s + 1);
      }
      return next;
    });
  }, []);

  const handleToast = useCallback((nextToast) => {
    setToast({ ...nextToast, id: Date.now() });
  }, []);

  const isGalaxy = activePage === "Galaxy";
  const hideMobileSearch = activePage === "Galaxy" || activePage === "Taste Fusion";
  const compactMobileSearch = activePage === "My Library" || activePage === "Profile";

  // Force Dark-Mode chrome across the entire app while on the Galaxy page
  useEffect(() => {
    if (!isGalaxy) return;

    const root = document.documentElement;
    const prevTheme = root.getAttribute("data-theme") || localStorage.getItem("mv-theme") || "dark";
    const hadDarkClass = root.classList.contains("dark");

    root.setAttribute("data-theme", "dark");
    root.classList.add("dark");

    return () => {
      root.setAttribute("data-theme", prevTheme);
      if (hadDarkClass || prevTheme === "dark") {
        root.classList.add("dark");
      } else {
        root.classList.remove("dark");
      }
    };
  }, [isGalaxy]);

  return (
    <div
      className={`relative isolate min-h-screen overflow-x-hidden ${
        isGalaxy ? "bg-[#03040B] text-white" : "bg-[var(--mv-bg)] text-[var(--mv-text)]"
      } transition-colors duration-200`}
    >
      {!isGalaxy && <SmoothScroll />}
      {!isGalaxy && <div className="mv-background-glow" aria-hidden="true" />}

      {!isDesktop && isMobileChatOpen && (
        <div
          aria-hidden="true"
          onClick={() => setIsMobileChatOpen(false)}
          className="fixed inset-0 z-[35] bg-transparent"
        />
      )}

      <Sidebar
        active={navActivePage}
        onChange={onPageChange}
        isGalaxy={isGalaxy}
        isMorphedChat={!isDesktop && isMobileChatOpen}
        centerSlot={
          !isDesktop ? (
            <CinemaSprite
              variant="dock"
              isCommandOpen={isMobileChatOpen}
              onCommandOpenChange={setIsMobileChatOpen}
              onNavigate={onPageChange}
              onOpenFusion={onOpenFusion}
              onOpenWrap={onOpenWrap}
            />
          ) : null
        }
      />

      {isDesktop && (
        <CinemaSprite
          variant="floating"
          isCommandOpen={isDesktopSpriteOpen}
          onCommandOpenChange={setIsDesktopSpriteOpen}
          summonSignal={desktopSummonSignal}
          onNavigate={onPageChange}
          onOpenFusion={onOpenFusion}
          onOpenWrap={onOpenWrap}
        />
      )}

      <main className="relative ml-0 min-w-0 md:ml-24">
        {/* Floating Header across full width */}
        <header
          className={`mv-floating-header sticky top-0 z-30 w-full border-none transition-all ${
            isGalaxy
              ? "!bg-transparent !bg-none text-white pointer-events-none z-30 [&_.mv-glass]:!bg-black/45 [&_.mv-glass]:!border-white/10 [&_.mv-glass]:!text-white [&_input]:!text-white [&_input::placeholder]:!text-white/40"
              : ""
          }`}
        >
          {/* Masked blur & gradient layer: spans full viewport width from edge to edge (x=0 to 100vw) */}
          {!isGalaxy && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 md:-left-24 right-0 bg-gradient-to-b from-[var(--mv-bg)] via-[var(--mv-bg)]/65 to-transparent dark:from-[#0d0a0c]/90 dark:via-[#0d0a0c]/65 dark:to-transparent backdrop-blur-md [mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)]"
            />
          )}

          <div className="relative pointer-events-none px-4 py-2.5 flex items-center justify-between gap-3 w-full md:px-8 lg:px-10 md:py-3 lg:py-4">
            {/* 35MM Logo Wordmark on left */}
            <div className="pointer-events-auto flex items-center justify-start shrink-0 min-w-0 overflow-visible py-0.5">
              <BrandLogo
                forceDark={isGalaxy}
                sizeClass="text-[16px] md:text-[18px] lg:text-[20px]"
              />
            </div>

            {/* Frosted-Glass Search Pill centered on desktop, context-aware on mobile */}
            <div
              className={`pointer-events-auto flex-1 min-w-0 justify-end md:absolute md:left-1/2 md:-translate-x-1/2 md:max-w-md lg:max-w-[492px] md:w-full md:mx-auto md:justify-center md:items-center md:gap-2 ${
                hideMobileSearch ? "hidden md:flex" : "flex"
              }`}
            >
              <Searchbar
                value={searchQuery}
                onChange={onSearchChange}
                onToast={handleToast}
                onSelectUser={onViewUser}
                mobileCompact={compactMobileSearch}
                className="md:flex-1 md:min-w-0"
              />

              <button
                type="button"
                data-sprite-trigger="true"
                onClick={handleDesktopSpriteToggle}
                aria-label="Ask 35mm (⌘J)"
                aria-expanded={isDesktopSpriteOpen}
                className={`group relative hidden md:flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer ${
                  isDesktopSpriteOpen
                    ? "border-[#e11d48]/55 bg-[#e11d48]/14 shadow-[0_4px_14px_rgba(225,29,72,0.25)]"
                    : "border-black/[0.06] dark:border-white/[0.09] bg-black/[0.05] dark:bg-white/[0.07] hover:border-[#e11d48]/40 hover:bg-[#e11d48]/10 hover:shadow-[0_4px_14px_rgba(225,29,72,0.2)]"
                }`}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="-48 -48 96 96"
                  aria-hidden="true"
                  className="pointer-events-none transition-transform duration-200 group-hover:scale-105"
                >
                  <g fill="#e11d48">
                    <circle cx="1" cy="2" r="30" />
                    <circle cx="-5" cy="-23" r="22" />
                    <circle cx="22" cy="-13" r="19" />
                    <circle cx="23" cy="16" r="20" />
                    <circle cx="-18" cy="20" r="22" />
                    <circle cx="-24" cy="-8" r="18" />
                  </g>
                  <rect x="-13" y="-11.5" width="10.5" height="19" rx="5.25" fill="#FFFDFC" />
                  <rect x="2.5" y="-11.5" width="10.5" height="19" rx="5.25" fill="#FFFDFC" />
                </svg>

                <span
                  aria-hidden="true"
                  className="mv-tooltip pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-medium opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  Ask 35mm (⌘J)
                </span>
              </button>
            </div>

            {/* Global Appearance Menu (desktop only) */}
            <div className="pointer-events-auto hidden md:flex items-center justify-end shrink-0 md:ml-auto">
              <AppearanceMenu
                onFontChange={setFontKey}
                onLogout={onLogout}
              />
            </div>
          </div>
        </header>

        <div className={isGalaxy ? "w-full px-4 pb-32 md:px-0 md:pb-0" : "mx-auto w-full max-w-[1560px] px-4 pb-32 pt-2 sm:px-6 md:pb-12 lg:px-8"}>
          {children}
        </div>
      </main>

      <Toast
        toast={toast}
        onDismiss={() => setToast(null)}
        onAction={() => {
          setToast(null);
          onPageChange("My Library");
        }}
      />

      {activeMediaDetail && (
        <MediaDetailDrawer
          initialMedia={activeMediaDetail}
          onClose={() => setActiveMediaDetail(null)}
          onToast={handleToast}
        />
      )}
    </div>
  );
}