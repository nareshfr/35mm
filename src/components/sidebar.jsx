import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { currentUser } from "../data/mockData";
import { getSession, isRealSupabaseUser, subscribeAuth } from "../services/authService";
import { getProfile, subscribeSocial } from "../services/socialService";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";

const DESKTOP_NAV_ITEMS = ["Home", "My Library", "Friends", "Galaxy", "Taste Fusion", "Profile"];
const MOBILE_LEFT_ITEMS = ["Home", "My Library"];
const MOBILE_RIGHT_ITEMS = ["Friends", "Profile"];

const NAV_DATA_IDS = {
  Home: "home",
  "My Library": "library",
  Friends: "friends",
  Galaxy: "galaxy",
  "Taste Fusion": "fusion",
  Profile: "profile",
};

function DockIcon({ name, active }) {
  const commonProps = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    "aria-hidden": true,
    className: "h-5 w-5 md:h-[22px] md:w-[22px] pointer-events-none",
  };

  switch (name) {
    case "Home":
      return active ? (
        <svg {...commonProps} fill="currentColor">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M11.36 3.22a1 1 0 0 1 1.28 0l8 6.5a1 1 0 0 1 .36.78V19.5A1.5 1.5 0 0 1 19.5 21H14.5v-5.25a2.5 2.5 0 0 0-5 0V21H4.5A1.5 1.5 0 0 1 3 19.5V10.5a1 1 0 0 1 .36-.78l8-6.5Z"
          />
        </svg>
      ) : (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 10.5 12 3.5l8.5 7v9a1.25 1.25 0 0 1-1.25 1.25H4.75A1.25 1.25 0 0 1 3.5 19.5v-9Z" />
          <path d="M9.75 20.75v-5.25a2.25 2.25 0 0 1 4.5 0v5.25" />
        </svg>
      );

    case "My Library":
      return active ? (
        <svg {...commonProps} fill="currentColor">
          <rect x="3" y="4" width="4.4" height="16" rx="1.1" />
          <rect x="9.3" y="4" width="4.4" height="16" rx="1.1" fillOpacity="0.72" />
          <path d="M15.4 5.15a1 1 0 0 1 .76-1.18l2.5-.55a1 1 0 0 1 1.19.77l2.9 14.3a1 1 0 0 1-.76 1.18l-2.5.55a1 1 0 0 1-1.19-.77L15.4 5.15Z" />
        </svg>
      ) : (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.25" y="4.25" width="4" height="15.5" rx="0.9" />
          <rect x="9.5" y="4.25" width="4" height="15.5" rx="0.9" />
          <path d="m15.75 4.8 3.5-.8 3 15-3.5.8-3-15Z" />
        </svg>
      );

    case "Friends":
      return active ? (
        <svg {...commonProps} fill="currentColor">
          <circle cx="9" cy="8" r="3.4" />
          <path d="M2.75 19.5c0-3.1 2.8-5.25 6.25-5.25s6.25 2.15 6.25 5.25a.75.75 0 0 1-.75.75H3.5a.75.75 0 0 1-.75-.75Z" />
          <circle cx="16.4" cy="8.6" r="2.6" fillOpacity="0.6" />
          <path d="M16.1 14.4c2.85.22 5.15 2.1 5.15 4.85a.75.75 0 0 1-.75.75h-3.65a6.1 6.1 0 0 0-1.9-4.1c.35-.62.72-1.12 1.15-1.5Z" fillOpacity="0.6" />
        </svg>
      ) : (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3.25" />
          <path d="M3 19.75c0-3.1 2.7-5.25 6-5.25s6 2.15 6 5.25" />
          <circle cx="16.5" cy="8.75" r="2.4" />
          <path d="M16.5 14.75c2.45.35 4.5 2.15 4.5 4.75" />
        </svg>
      );

    case "Galaxy":
      return active ? (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="12" cy="12" rx="9.2" ry="3.9" transform="rotate(-28 12 12)" strokeOpacity="0.7" />
          <path
            d="M12 5.75 13.5 9.8 17.5 11.3l-4 1.5L12 16.85l-1.5-4.05-4-1.5 4-1.5L12 5.75Z"
            fill="currentColor"
            stroke="none"
          />
          <circle cx="18.6" cy="7.3" r="1.45" fill="currentColor" stroke="none" />
        </svg>
      ) : (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="12" cy="12" rx="9.2" ry="3.9" transform="rotate(-28 12 12)" />
          <path d="M12 6.8 13.15 10l3.2 1.15-3.2 1.15L12 15.5l-1.15-3.2-3.2-1.15 3.2-1.15L12 6.8Z" />
          <circle cx="18.6" cy="7.3" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );

    case "Taste Fusion":
      return active ? (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9.1" cy="12" r="5.6" strokeOpacity="0.85" />
          <circle cx="14.9" cy="12" r="5.6" strokeOpacity="0.85" />
          <path d="M12 7.2a5.6 5.6 0 0 1 0 9.6 5.6 5.6 0 0 1 0-9.6Z" fill="currentColor" stroke="none" />
        </svg>
      ) : (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9.1" cy="12" r="5.6" />
          <circle cx="14.9" cy="12" r="5.6" />
          <path d="M12 7.2a5.6 5.6 0 0 1 0 9.6 5.6 5.6 0 0 1 0-9.6Z" fill="currentColor" fillOpacity="0.22" stroke="none" />
        </svg>
      );

    case "Profile":
    default:
      return active ? (
        <svg {...commonProps} fill="currentColor">
          <circle cx="12" cy="8.1" r="3.8" />
          <path d="M4.75 19.75c0-3.55 3.25-5.9 7.25-5.9s7.25 2.35 7.25 5.9a.75.75 0 0 1-.75.75h-13a.75.75 0 0 1-.75-.75Z" />
        </svg>
      ) : (
        <svg {...commonProps} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8.1" r="3.6" />
          <path d="M5 20.25c0-3.45 3.1-5.75 7-5.75s7 2.3 7 5.75" />
        </svg>
      );
  }
}

export default function Sidebar({
  active,
  onChange,
  isGalaxy = false,
  isMorphedChat = false,
  centerSlot = null,
  desktopBottomSlot = null,
}) {
  const buttonRefs = useRef({});
  const [indicator, setIndicator] = useState(null);
  const [isStretching, setIsStretching] = useState(false);
  const isFirstRender = useRef(true);
  const stretchTimerRef = useRef(null);

  const [profileMeta, setProfileMeta] = useState(() => {
    const session = getSession();
    const isReal = isRealSupabaseUser();
    const fallbackAvatar = !isReal ? currentUser.avatar : "";
    const rawAvatar = session?.user?.avatar || fallbackAvatar;
    return {
      avatar: sanitizeImageUrl(rawAvatar) || "",
      name: session?.user?.name || (!isReal ? currentUser.name : "You"),
    };
  });
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    let activeMount = true;

    const refreshProfile = () => {
      const session = getSession();
      const isReal = isRealSupabaseUser();
      getProfile()
        .then((prof) => {
          if (!activeMount) return;
          const nextAvatar =
            sanitizeImageUrl(prof?.avatar || session?.user?.avatar || (!isReal ? currentUser.avatar : "")) ||
            "";
          const nextName = prof?.name || session?.user?.name || (!isReal ? currentUser.name : "You");
          setAvatarFailed(false);
          setProfileMeta({ avatar: nextAvatar, name: nextName });
        })
        .catch(() => {});
    };

    refreshProfile();
    const unsubSocial = subscribeSocial(refreshProfile);
    const unsubAuth = subscribeAuth(refreshProfile);
    return () => {
      activeMount = false;
      unsubSocial();
      unsubAuth();
    };
  }, []);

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

  const showIndicator =
    Boolean(indicator) &&
    active !== "Profile" &&
    !(!isDesktop && isMorphedChat) &&
    (isDesktop || MOBILE_LEFT_ITEMS.includes(active) || MOBILE_RIGHT_ITEMS.includes(active));

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator]);

  useEffect(() => {
    if (isMorphedChat) return undefined;
    const rafId = requestAnimationFrame(() => updateIndicator());
    return () => cancelAnimationFrame(rafId);
  }, [isDesktop, isMorphedChat, updateIndicator]);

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

  const profileInitial = (profileMeta.name || "U").trim().charAt(0).toUpperCase() || "U";
  const hasProfileAvatar = Boolean(profileMeta.avatar) && !avatarFailed;

  const renderNavButton = (name) => {
    const isActive = active === name;
    const isProfileBtn = name === "Profile";

    return (
      <button
        key={name}
        ref={(el) => (buttonRefs.current[name] = el)}
        type="button"
        data-nav-id={NAV_DATA_IDS[name]}
        aria-label={name}
        aria-current={isActive ? "page" : undefined}
        onClick={() => onChange(name)}
        className={`mv-nav-button group relative z-10 grid h-10 w-10 md:h-12 md:w-12
          shrink-0 place-items-center rounded-full border outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e11d48]/40
          ${
            isProfileBtn
              ? "!bg-transparent !border-transparent !shadow-none"
              : isActive
              ? indicator
                ? "!bg-transparent !border-transparent !shadow-none text-[var(--mv-active-text)]"
                : "mv-active"
              : "mv-inactive"
          }`}
      >
        {isProfileBtn ? (
          hasProfileAvatar ? (
            <img
              src={profileMeta.avatar}
              alt={profileMeta.name || "Profile"}
              onError={() => setAvatarFailed(true)}
              className={`h-7 w-7 rounded-full object-cover transition-all duration-150 ${
                isActive
                  ? "ring-2 ring-[#e11d48] ring-offset-2 ring-offset-transparent scale-105"
                  : "opacity-90 group-hover:opacity-100 group-hover:scale-105"
              }`}
            />
          ) : (
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 dark:bg-zinc-800 text-[11px] font-bold text-[var(--mv-text)] transition-all duration-150 ${
                isActive
                  ? "ring-2 ring-[#e11d48] ring-offset-2 ring-offset-transparent scale-105"
                  : "opacity-90 group-hover:opacity-100 group-hover:scale-105"
              }`}
            >
              {profileInitial}
            </span>
          )
        ) : (
          <DockIcon name={name} active={isActive} />
        )}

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
  };

  const morphedMobile = !isDesktop && isMorphedChat;

  return (
    <div className="contents md:fixed md:top-1/2 md:left-5 md:-translate-y-1/2 md:z-50 md:flex md:flex-col md:items-center md:gap-3 md:pointer-events-none">
      <nav
        aria-label={morphedMobile ? "35mm companion input" : "Main navigation"}
        className={`mv-glass pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 translate-y-0 z-40 flex flex-row items-center overflow-visible rounded-full backdrop-blur-xl border border-white/10 shadow-2xl md:relative md:bottom-auto md:top-auto md:left-auto md:translate-y-0 md:translate-x-0 md:flex-col md:gap-3 md:p-2 md:px-2 md:py-2 md:z-10 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          morphedMobile
            ? "w-[calc(100vw-24px)] max-w-md gap-2 px-3 py-2"
            : "gap-1.5 px-3 py-1.5"
        } ${
          isGalaxy
            ? "!bg-black/60 !border-white/10 !text-white [&_.mv-inactive]:!text-white/60 [&_.mv-inactive:hover]:!text-white [&_.mv-inactive:hover]:!bg-white/10"
            : ""
        }`}
      >
        {/* Crisp Single Sliding Indicator (strictly across non-Profile route icons) */}
        {showIndicator && (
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
                ? "var(--mv-accent)"
                : "var(--mv-active-bg)",
              boxShadow: isGalaxy
                ? "inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 14px rgba(225, 29, 72, 0.35)"
                : "inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 14px var(--mv-glow-1)",
              border: isGalaxy
                ? "1px solid rgba(255, 255, 255, 0.2)"
                : "1px solid var(--mv-accent)",
            }}
          />
        )}

        {isDesktop ? (
          DESKTOP_NAV_ITEMS.map((name) => renderNavButton(name))
        ) : (
          <>
            {!morphedMobile && MOBILE_LEFT_ITEMS.map((name) => renderNavButton(name))}
            {centerSlot}
            {!morphedMobile && MOBILE_RIGHT_ITEMS.map((name) => renderNavButton(name))}
          </>
        )}
      </nav>
      {isDesktop && desktopBottomSlot}
    </div>
  );
}