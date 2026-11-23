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
  const navRef = useRef(null);
  const buttonRefs = useRef({});
  const [indicator, setIndicator] = useState(null);
  const [prevActive, setPrevActive] = useState(active);
  const [popAnimation, setPopAnimation] = useState(0);

  if (prevActive !== active) {
    setPrevActive(active);
    setPopAnimation((prev) => prev + 1);
  }

  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const updateIndicator = useCallback(() => {
    const btn = buttonRefs.current[active];
    const nav = navRef.current;
    if (!btn || !nav) return;

    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();

    setIndicator({
      x: btnRect.left - navRect.left,
      y: btnRect.top - navRect.top,
      w: btnRect.width,
      h: btnRect.height,
    });
  }, [active]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator]);

  useEffect(() => {
    const handleResize = () => updateIndicator();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [updateIndicator]);

  return (
    <>
      {/* Hidden SVG defining #dock-goo-filter */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute h-0 w-0 overflow-hidden"
        style={{ position: "absolute", width: 0, height: 0, pointerEvents: "none" }}
      >
        <defs>
          <filter id="dock-goo-filter" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
            <feColorMatrix
              in="blur"
              type="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      <nav
        ref={navRef}
        aria-label="Main navigation"
        className={`mv-glass fixed bottom-4 left-1/2 -translate-x-1/2 translate-y-0 z-40 flex flex-row items-center gap-1 px-2.5 py-1.5 rounded-full backdrop-blur-xl border border-white/10 shadow-2xl md:bottom-auto md:top-1/2 md:left-6 md:-translate-y-1/2 md:translate-x-0 md:flex-col md:gap-3 md:p-2 md:px-2 md:py-2 md:z-50 transition-all duration-200 ${
          isGalaxy
            ? "!bg-black/60 !border-white/10 !text-white [&_.mv-inactive]:!text-white/60 [&_.mv-inactive:hover]:!text-white [&_.mv-inactive:hover]:!bg-white/10"
            : ""
        }`}
      >
        {/* Background Goo Layer strictly behind crisp icons */}
        {indicator && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-visible"
            style={{ filter: "url(#dock-goo-filter)" }}
          >
            {/* Trailing slower blob (liquid stretch-and-snap bridge) */}
            <div
              className="absolute left-0 top-0 rounded-full"
              style={{
                width: indicator.w * 0.76,
                height: indicator.h * 0.76,
                transform: `translate3d(${indicator.x + indicator.w * 0.12}px, ${indicator.y + indicator.h * 0.12}px, 0)`,
                transition: reducedMotion
                  ? "none"
                  : "transform 510ms cubic-bezier(0.22, 1, 0.36, 1), width 250ms ease, height 250ms ease",
                background: isGalaxy
                  ? "linear-gradient(145deg, #3A1828, #200E16)"
                  : "var(--mv-active-bg)",
              }}
            />

            {/* Leading active pill/circle */}
            <div
              className="absolute left-0 top-0 rounded-full"
              style={{
                width: indicator.w,
                height: indicator.h,
                transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
                transition: reducedMotion
                  ? "none"
                  : "transform 420ms cubic-bezier(0.34, 1.45, 0.64, 1), width 250ms ease, height 250ms ease",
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
            >
              {/* 4 Micro-droplets that pop outward on tab switch */}
              {popAnimation > 0 && !reducedMotion && (
                <div key={popAnimation} className="absolute inset-0 pointer-events-none">
                  <span
                    className="absolute top-1/2 left-1/2 -ml-1 -mt-1 w-2 h-2 rounded-full pointer-events-none"
                    style={{
                      background: isGalaxy ? "#E58498" : "var(--mv-accent-deep, #D9A0B4)",
                      animation: "dock-droplet-top 450ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards",
                    }}
                  />
                  <span
                    className="absolute top-1/2 left-1/2 -ml-1 -mt-1 w-2 h-2 rounded-full pointer-events-none"
                    style={{
                      background: isGalaxy ? "#E58498" : "var(--mv-accent-deep, #D9A0B4)",
                      animation: "dock-droplet-right 450ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards",
                    }}
                  />
                  <span
                    className="absolute top-1/2 left-1/2 -ml-1 -mt-1 w-2 h-2 rounded-full pointer-events-none"
                    style={{
                      background: isGalaxy ? "#E58498" : "var(--mv-accent-deep, #D9A0B4)",
                      animation: "dock-droplet-bottom 450ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards",
                    }}
                  />
                  <span
                    className="absolute top-1/2 left-1/2 -ml-1 -mt-1 w-2 h-2 rounded-full pointer-events-none"
                    style={{
                      background: isGalaxy ? "#E58498" : "var(--mv-accent-deep, #D9A0B4)",
                      animation: "dock-droplet-left 450ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards",
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Crisp Button Icons strictly on z-10 above the goo layer */}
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
                      ? "mv-active !bg-transparent !shadow-none"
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
    </>
  );
}