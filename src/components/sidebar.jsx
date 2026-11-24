import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";

const items = [
  {
    name: "Home",
    path: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  },
  {
    name: "My Library",
    path: "M3 4h4v16H3zM10 4h4v16h-4zM17 5l3-1 3 15-3 1z",
  },
  {
    name: "Friends",
    path: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  },
  {
    name: "Galaxy",
    path: "M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1M12 8l1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2Z",
  },
  {
    name: "Taste Fusion",
    path: "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
  },
  {
    name: "Profile",
    path: "M19 21v-2a7 7 0 0 0-14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  },
];

export default function Sidebar({ active, onChange, isGalaxy = false }) {
  const buttonRefs = useRef({});
  const [indicator, setIndicator] = useState(null);
  const [isStretching, setIsStretching] = useState(false);
  const isFirstRender = useRef(true);
  const stretchTimerRef = useRef(null);

  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 768;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleMotion = (e) => setReducedMotion(e.matches);
    mq.addEventListener("change", handleMotion);

    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener("resize", handleResize);

    return () => {
      mq.removeEventListener("change", handleMotion);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  const updateIndicator = useCallback(() => {
    const btn = buttonRefs.current[active];
    if (!btn) return;

    setIndicator({
      x: btn.offsetLeft,
      y: btn.offsetTop,
      w: btn.offsetWidth,
      h: btn.offsetHeight,
    });
  }, [active]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator]);

  useEffect(() => {
    window.addEventListener("resize", updateIndicator);
    return () => window.removeEventListener("resize", updateIndicator);
  }, [updateIndicator]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (reducedMotion) return;

    const rafId = requestAnimationFrame(() => {
      setIsStretching(true);
      if (stretchTimerRef.current) clearTimeout(stretchTimerRef.current);
      stretchTimerRef.current = setTimeout(() => {
        setIsStretching(false);
      }, 140);
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (stretchTimerRef.current) clearTimeout(stretchTimerRef.current);
    };
  }, [active, reducedMotion]);

  return (
    <nav
      aria-label="Main navigation"
      className={`mv-glass fixed bottom-4 left-1/2 -translate-x-1/2 translate-y-0 z-40 flex flex-row items-center gap-1 px-2.5 py-1.5 rounded-full backdrop-blur-xl border border-white/10 shadow-2xl md:bottom-auto md:top-1/2 md:left-6 md:-translate-y-1/2 md:translate-x-0 md:flex-col md:gap-3 md:p-2 md:px-2 md:py-2 md:z-50 transition-all duration-200 ${
        isGalaxy
          ? "!bg-black/60 !border-white/10 !text-white [&_.mv-inactive]:!text-white/60 [&_.mv-inactive:hover]:!text-white [&_.mv-inactive:hover]:!bg-white/10"
          : ""
      }`}
    >
      {/* Crisp Single Sliding Indicator (previous visual styling + new spring/stretch animation) */}
      {indicator && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 rounded-full"
          style={{
            width: indicator.w,
            height: indicator.h,
            transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0) ${
              isStretching
                ? isDesktop
                  ? "scaleY(1.12) scaleX(0.92)"
                  : "scaleX(1.12) scaleY(0.92)"
                : "scale(1)"
            }`,
            transformOrigin: "center center",
            transition: reducedMotion
              ? "none"
              : "transform 340ms cubic-bezier(0.32, 1.25, 0.6, 1)",
            background: isGalaxy
              ? "linear-gradient(145deg, #3A1828, #200E16)"
              : "var(--mv-active-bg)",
            boxShadow: isGalaxy
              ? "inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 14px rgba(110, 30, 59, 0.45)"
              : "inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 14px var(--mv-glow-1)",
            border: isGalaxy
              ? "1px solid rgba(255, 255, 255, 0.2)"
              : "1px solid var(--mv-accent)",
          }}
        />
      )}

      {/* Nav Buttons (previous design + transparent active background to prevent duplicate circle) */}
      {items.map(({ name, path }) => {
        const isActive = active === name;
        return (
          <button
            key={name}
            ref={(el) => (buttonRefs.current[name] = el)}
            type="button"
            aria-label={name}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onChange(name)}
            className={`mv-nav-button group relative z-10 grid h-10 w-10 md:h-12 md:w-12
              shrink-0 place-items-center rounded-full border
              ${
                isActive
                  ? indicator
                    ? "!bg-transparent !border-transparent !shadow-none text-[var(--mv-active-text)]"
                    : "mv-active"
                  : "mv-inactive"
              }`}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="h-5 w-5 md:h-[22px] md:w-[22px] pointer-events-none"
            >
              <path d={path} />
            </svg>

            <span
              aria-hidden="true"
              className="mv-tooltip pointer-events-none absolute left-full
                ml-5 whitespace-nowrap rounded-xl px-3 py-2 text-xs
                opacity-0 group-hover:opacity-100
                group-focus-visible:opacity-100 hidden md:block"
            >
              {name}
            </span>
          </button>
        );
      })}
    </nav>
  );
}