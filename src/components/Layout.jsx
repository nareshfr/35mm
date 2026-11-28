import { useState, useEffect, useCallback } from "react";
import SmoothScroll from "./SmoothScroll";
import Sidebar from "./sidebar";
import Searchbar from "./Searchbar";
import Shuffle from "./Shuffle";
import AppearanceMenu from "./AppearanceMenu";
import Toast from "./Toast";
import MediaDetailDrawer from "./MediaDetailDrawer";
import CinemaSprite from "./CinemaSprite";
import { OPEN_MEDIA_EVENT } from "../services/mediaDetails";

export default function Layout({
  activePage,
  onPageChange,
  onOpenFusion,
  onOpenWrap,
  searchQuery,
  onSearchChange,
  onLogout,
  onViewUser,
  children,
}) {
  const [fontKey, setFontKey] = useState("helvetica");
  const [toast, setToast] = useState(null);
  const [activeMediaDetail, setActiveMediaDetail] = useState(null);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleResize = () => {
      const desktop = window.innerWidth >= 768;
      setIsDesktop(desktop);
      if (desktop) setIsMobileChatOpen(false);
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

  const handleToast = useCallback((nextToast) => {
    setToast({ ...nextToast, id: Date.now() });
  }, []);

  const isGalaxy = activePage === "Galaxy";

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
        active={activePage}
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
            {/* 35mm Logo Wordmark on left */}
            <div className="pointer-events-auto flex items-center justify-start shrink-0 min-w-0 overflow-visible py-0.5">
              <Shuffle
                key={`${fontKey}-${isGalaxy ? "galaxy" : "normal"}`}
                text="35mm"
                tag="span"
                className="whitespace-nowrap select-none overflow-visible"
                style={{
                  fontFamily: '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif',
                  fontWeight: 900,
                  fontStyle: "italic",
                  fontSize: "clamp(15px, 3.8vw, 19px)",
                  letterSpacing: "0.02em",
                  color: isGalaxy ? "#FFFFFF" : "var(--mv-text)",
                  display: "inline-block",
                  lineHeight: 1.25,
                  paddingRight: "4px",
                  paddingBottom: "1px",
                }}
                textAlign="left"
                effect="slide"
                shuffleDirection="right"
                duration={0.35}
                animationMode="evenodd"
                shuffleTimes={1}
                ease="power3.out"
                stagger={0.03}
                threshold={0.1}
                triggerOnce={true}
                triggerOnHover={true}
                hoverRadius={0}
                motionBlur={false}
                respectReducedMotion={true}
              />
            </div>

            {/* Frosted-Glass Search Pill on right on mobile, centered on desktop */}
            <div className="pointer-events-auto max-w-[230px] flex-1 min-w-0 flex justify-end md:absolute md:left-1/2 md:-translate-x-1/2 md:max-w-md md:w-full md:mx-auto md:justify-center">
              <Searchbar
                value={searchQuery}
                onChange={onSearchChange}
                onToast={handleToast}
                onSelectUser={onViewUser}
              />
            </div>

            {/* Desktop-only Appearance Menu */}
            <div className="pointer-events-auto hidden md:flex items-center justify-end ml-auto shrink-0">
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

      {isDesktop && (
        <CinemaSprite
          variant="floating"
          onNavigate={onPageChange}
          onOpenFusion={onOpenFusion}
          onOpenWrap={onOpenWrap}
        />
      )}
    </div>
  );
}