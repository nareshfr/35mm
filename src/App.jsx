import { useState, useEffect, Suspense, lazy } from "react";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import OnboardingModal from "./components/OnboardingModal";
import CinemaLoader from "./components/CinemaLoader";

const PAGE_LOADER_CONTEXT = {
  Home: "home",
  "My Library": "library",
  Friends: "friends",
  Galaxy: "galaxy",
  "Taste Fusion": "fusion",
  Profile: "profile",
  Wrap: "wrap",
};
import {
  initAuthListener,
  subscribeAuth,
  getSession,
  getOwnProfileForOnboarding,
  isRealSupabaseUser,
  logout,
} from "./services/authService";

const Library = lazy(() => import("./pages/Library"));
const Friends = lazy(() => import("./pages/Friends"));
const Galaxy = lazy(() => import("./pages/Galaxy"));
const Profile = lazy(() => import("./pages/Profile"));
const TasteFusion = lazy(() => import("./pages/TasteFusion"));
const WrapStudio = lazy(() => import("./pages/WrapStudio"));

function parseInitialRoute() {
  if (typeof window === "undefined") {
    return { page: "Home", friendId: null, wrapUserId: null, fusionFriendId: "f1" };
  }
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(window.location.search);

  const uMatch = path.match(/^\/u\/([^/]+)$/i);
  if (uMatch) {
    return { page: "Profile", friendId: decodeURIComponent(uMatch[1]), wrapUserId: null, fusionFriendId: "f1" };
  }
  if (params.get("u")) {
    return { page: "Profile", friendId: params.get("u"), wrapUserId: null, fusionFriendId: "f1" };
  }

  const wrapMatch = path.match(/^\/wrap\/([^/]+)$/i);
  if (wrapMatch) {
    return { page: "Wrap", friendId: null, wrapUserId: decodeURIComponent(wrapMatch[1]), fusionFriendId: "f1" };
  }
  if (path.toLowerCase() === "/wrap" || params.has("wrap")) {
    return { page: "Wrap", friendId: null, wrapUserId: params.get("wrap") || null, fusionFriendId: "f1" };
  }

  const fusionMatch = path.match(/^\/fusion\/([^/]+)$/i);
  if (fusionMatch) {
    return { page: "Taste Fusion", friendId: null, wrapUserId: null, fusionFriendId: decodeURIComponent(fusionMatch[1]) };
  }
  if (path.toLowerCase() === "/fusion" || params.has("fusion")) {
    return { page: "Taste Fusion", friendId: null, wrapUserId: null, fusionFriendId: params.get("fusion") || "f1" };
  }

  const lower = path.toLowerCase();
  if (lower === "/library") return { page: "My Library", friendId: null, wrapUserId: null, fusionFriendId: "f1" };
  if (lower === "/friends") return { page: "Friends", friendId: null, wrapUserId: null, fusionFriendId: "f1" };
  if (lower === "/galaxy") return { page: "Galaxy", friendId: null, wrapUserId: null, fusionFriendId: "f1" };
  if (lower === "/profile") return { page: "Profile", friendId: null, wrapUserId: null, fusionFriendId: "f1" };

  return { page: "Home", friendId: null, wrapUserId: null, fusionFriendId: "f1" };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPendingOAuthCallback() {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.location.search.includes("code=") ||
      window.location.hash.includes("access_token=") ||
      window.location.hash.includes("refresh_token=")
  );
}

function formatProfilePath(friendId) {
  const clean = String(friendId || "").replace(/^@/, "").trim();
  if (!clean) return "/profile";
  if (UUID_REGEX.test(clean)) return `/u/${clean}`;
  return `/u/@${encodeURIComponent(clean)}`;
}

function syncBrowserUrl(
  page,
  { friendId = null, wrapUserId = null, fusionFriendId = null, wrapPeriod = null } = {},
  { replace = false } = {}
) {
  if (typeof window === "undefined" || isPendingOAuthCallback()) return;

  let targetPath = "/";
  if (page === "Profile") {
    targetPath = friendId ? formatProfilePath(friendId) : "/profile";
  } else if (page === "Wrap") {
    targetPath = wrapUserId ? `/wrap/${encodeURIComponent(String(wrapUserId).replace(/^@/, ""))}` : "/wrap";
    if (wrapPeriod === "yearly") targetPath += "?period=yearly";
  } else if (page === "Taste Fusion") {
    targetPath = fusionFriendId && fusionFriendId !== "f1"
      ? `/fusion/${encodeURIComponent(String(fusionFriendId).replace(/^@/, ""))}`
      : "/fusion";
  } else if (page === "My Library") {
    targetPath = "/library";
  } else if (page === "Friends") {
    targetPath = "/friends";
  } else if (page === "Galaxy") {
    targetPath = "/galaxy";
  }

  const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (window.location.pathname !== targetPath.split("?")[0]) {
    if (replace) {
      window.history.replaceState(null, "", targetPath);
    } else {
      window.history.pushState(null, "", targetPath);
    }
  } else if (currentFull !== targetPath) {
    window.history.replaceState(null, "", targetPath);
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [initialRoute] = useState(() => parseInitialRoute());
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    if (typeof window !== "undefined") {
      return Boolean(getSession()) || sessionStorage.getItem("35mm-auth") === "true";
    }
    return false;
  });

  const [activePage, setActivePage] = useState(initialRoute.page);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewedFriendId, setViewedFriendId] = useState(initialRoute.friendId);
  const [fusionFriendId, setFusionFriendId] = useState(initialRoute.fusionFriendId);
  const [wrapUserId, setWrapUserId] = useState(initialRoute.wrapUserId);
  const [galaxyGenre, setGalaxyGenre] = useState(null);
  const [onboardingProfile, setOnboardingProfile] = useState(() => {
    if (!isRealSupabaseUser()) return null;
    const u = getSession()?.user;
    if (u?.onboarding_completed === false) {
      return {
        id: u.id,
        display_name: u.display_name || u.name || "",
        handle: u.handle || u.username || "",
        avatar_url: u.avatar_url || u.avatar || "",
        age: u.age ?? null,
        gender: u.gender ?? "Prefer not to say",
        onboarding_completed: false,
      };
    }
    return null;
  });
  const [isCheckingOnboarding, setIsCheckingOnboarding] = useState(() => isRealSupabaseUser());

  const refreshOnboardingGate = () => {
    if (!isRealSupabaseUser()) {
      setOnboardingProfile(null);
      setIsCheckingOnboarding(false);
      return;
    }

    const cachedUser = getSession()?.user;
    if (cachedUser?.onboarding_completed === false) {
      setOnboardingProfile({
        id: cachedUser.id,
        display_name: cachedUser.display_name || cachedUser.name || "",
        handle: cachedUser.handle || cachedUser.username || "",
        age: cachedUser.age ?? null,
        onboarding_completed: false,
      });
    }

    getOwnProfileForOnboarding()
      .then((prof) => {
        if (prof && prof.onboarding_completed === false) {
          setOnboardingProfile(prof);
        } else {
          setOnboardingProfile(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        setIsCheckingOnboarding(false);
      });
  };

  const handleLogin = () => {
    setIsAuthenticated(true);
    sessionStorage.setItem("35mm-auth", "true");
    if (typeof window !== "undefined" && window.location.pathname === "/login") {
      syncBrowserUrl(activePage, {}, { replace: true });
    }
    if (isRealSupabaseUser()) {
      setIsCheckingOnboarding(true);
      refreshOnboardingGate();
    }
  };

  const handleSkipAuth = () => {
    setIsAuthenticated(true);
    setOnboardingProfile(null);
    setIsCheckingOnboarding(false);
    sessionStorage.setItem("35mm-auth", "true");
    if (typeof window !== "undefined" && window.location.pathname === "/login") {
      syncBrowserUrl(activePage, {}, { replace: true });
    }
  };

  const handleLogout = async (redirectPath = "/") => {
    await logout();
    setIsAuthenticated(false);
    setOnboardingProfile(null);
    setIsCheckingOnboarding(false);
    setViewedFriendId(null);
    setWrapUserId(null);
    setActivePage("Home");
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", typeof redirectPath === "string" ? redirectPath : "/");
    }
  };

  const handleViewFriend = (id) => {
    const session = getSession();
    const ownId = session?.user?.id || null;
    if (!id || (ownId && id === ownId)) {
      setViewedFriendId(null);
      setActivePage("Profile");
      syncBrowserUrl("Profile", {});
      return;
    }
    setViewedFriendId(id);
    setActivePage("Profile");
    syncBrowserUrl("Profile", { friendId: id });
  };

  // Sync URL on browser back/forward navigation and strip stray non-OAuth hashes on boot
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash && !isPendingOAuthCallback()) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    const onPopState = () => {
      if (window.location.hash && !isPendingOAuthCallback()) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
      const next = parseInitialRoute();
      setActivePage(next.page);
      setViewedFriendId(next.friendId);
      setWrapUserId(next.wrapUserId);
      setFusionFriendId(next.fusionFriendId);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Wire custom event for navigating to friend profiles from anywhere
  useEffect(() => {
    const handleViewUserEvent = (e) => {
      const target = e.detail?.id || e.detail?.handle;
      if (target) {
        handleViewFriend(target);
      }
    };
    window.addEventListener("35mm:view-user", handleViewUserEvent);
    return () => window.removeEventListener("35mm:view-user", handleViewUserEvent);
  }, []);

  // Boot Supabase session persistence listener + global auth events
  useEffect(() => {
    let activeMount = true;
    if (isRealSupabaseUser()) {
      getOwnProfileForOnboarding()
        .then((prof) => {
          if (!activeMount) return;
          if (prof && prof.onboarding_completed === false) {
            setOnboardingProfile(prof);
          } else {
            setOnboardingProfile(null);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (activeMount) setIsCheckingOnboarding(false);
        });
    }

    const cleanupSupabase = initAuthListener(() => setAuthReady(true));
    const unsubAuth = subscribeAuth((session) => {
      const hasSession = Boolean(session) || sessionStorage.getItem("35mm-auth") === "true";
      setIsAuthenticated(hasSession);
      if (session?.user && !session.user.isGuest) {
        if (session.user.onboarding_completed === false) {
          setOnboardingProfile({
            id: session.user.id,
            display_name: session.user.display_name || session.user.name || "",
            handle: session.user.handle || session.user.username || "",
            avatar_url: session.user.avatar_url || session.user.avatar || "",
            age: session.user.age ?? null,
            gender: session.user.gender ?? "Prefer not to say",
            onboarding_completed: false,
          });
          setIsCheckingOnboarding(false);
        } else if (session.user.onboarding_completed === true) {
          setOnboardingProfile(null);
          setIsCheckingOnboarding(false);
        } else {
          refreshOnboardingGate();
        }
      } else {
        setOnboardingProfile(null);
        setIsCheckingOnboarding(false);
      }
    });
    const handleAuthEvent = () => {
      const isAuth = Boolean(getSession()) || sessionStorage.getItem("35mm-auth") === "true";
      setIsAuthenticated(isAuth);
    };
    const handleLogoutEvent = () => {
      setIsAuthenticated(false);
      setOnboardingProfile(null);
      setIsCheckingOnboarding(false);
    };
    window.addEventListener("35mm:auth-changed", handleAuthEvent);
    window.addEventListener("35mm:logout", handleLogoutEvent);
    return () => {
      activeMount = false;
      cleanupSupabase();
      unsubAuth();
      window.removeEventListener("35mm:auth-changed", handleAuthEvent);
      window.removeEventListener("35mm:logout", handleLogoutEvent);
    };
  }, []);

  const handleOpenFusion = (friendId) => {
    const target = friendId || fusionFriendId;
    if (friendId) {
      setFusionFriendId(friendId);
    }
    setActivePage("Taste Fusion");
    syncBrowserUrl("Taste Fusion", { fusionFriendId: target });
  };

  const handleOpenWrap = (userId, wrapPeriod) => {
    setWrapUserId(userId || null);
    setActivePage("Wrap");
    syncBrowserUrl("Wrap", { wrapUserId: userId || null, wrapPeriod });
  };

  const handlePageChange = (page, params = {}) => {
    if (page === "Profile") {
      setViewedFriendId(null);
    }
    if (page === "Galaxy") {
      setGalaxyGenre(params?.genre || null);
    }
    setActivePage(page);
    syncBrowserUrl(page, {
      friendId: page === "Profile" ? null : viewedFriendId,
      wrapUserId,
      fusionFriendId,
    });
  };

  const handleSearchChange = (nextQuery) => {
    setSearchQuery(nextQuery);
    const value = String(nextQuery || "");
    const trimmed = value.trim();
    if (
      trimmed.length > 0 &&
      !value.startsWith("@") &&
      !value.startsWith("/") &&
      activePage !== "My Library"
    ) {
      handlePageChange("My Library");
    }
  };

  if (!authReady) return <CinemaLoader label="Checking account…" />;

  // Login Page
  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} onSkip={handleSkipAuth} />;
  }

  // First-time onboarding gate for signed-in Supabase users with onboarding_completed === false
  if (isRealSupabaseUser() && onboardingProfile?.onboarding_completed === false) {
    return (
      <OnboardingModal
        key={`${onboardingProfile.id}:${onboardingProfile.display_name || ""}`}
        profile={onboardingProfile}
        onComplete={() => {
          setOnboardingProfile(null);
          setIsCheckingOnboarding(false);
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (isRealSupabaseUser() && isCheckingOnboarding && !onboardingProfile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--mv-bg)] text-[var(--mv-text)]">
        <CinemaLoader context="default" fullPage={false} label="Checking account…" />
      </div>
    );
  }

  // Main Authenticated Application
  const pages = {
    Home: (
      <Home
        onNavigate={handlePageChange}
        onViewFriend={handleViewFriend}
        onOpenFusion={handleOpenFusion}
        onOpenWrap={handleOpenWrap}
      />
    ),
    "My Library": <Library searchQuery={searchQuery} />,
    Friends: (
      <Friends
        onNavigate={handlePageChange}
        onViewFriend={handleViewFriend}
        onOpenFusion={handleOpenFusion}
      />
    ),
    Galaxy: <Galaxy initialGenre={galaxyGenre} onNavigate={handlePageChange} />,
    Profile: (
      <Profile
        key={viewedFriendId || "own"}
        friendId={viewedFriendId}
        onBack={() => {
          setViewedFriendId(null);
          setActivePage("Friends");
        }}
        onNavigate={handlePageChange}
        onViewUser={handleViewFriend}
        onOpenFusion={handleOpenFusion}
        onOpenWrap={handleOpenWrap}
        onLogout={handleLogout}
      />
    ),
    "Taste Fusion": (
      <TasteFusion
        key={fusionFriendId}
        initialFriendId={fusionFriendId}
        onBack={() => setActivePage("Friends")}
        onNavigate={handlePageChange}
        onViewFriend={handleViewFriend}
      />
    ),
    Wrap: (
      <WrapStudio
        key={`${wrapUserId || "own"}:${window.location.search}`}
        userId={wrapUserId}
        onBack={() => {
          if (wrapUserId) {
            setViewedFriendId(wrapUserId);
            setActivePage("Profile");
          } else {
            setActivePage("Profile");
          }
        }}
        onNavigate={handlePageChange}
        onOpenFusion={handleOpenFusion}
      />
    ),
  };

  const navActivePage = activePage === "Profile" && Boolean(viewedFriendId) ? "Friends" : activePage;

  return (
    <Layout
      activePage={activePage}
      navActivePage={navActivePage}
      onPageChange={handlePageChange}
      onOpenFusion={handleOpenFusion}
      onOpenWrap={handleOpenWrap}
      searchQuery={searchQuery}
      onSearchChange={handleSearchChange}
      onLogout={handleLogout}
      onViewUser={handleViewFriend}
    >
      <Suspense
        fallback={
          <CinemaLoader context={PAGE_LOADER_CONTEXT[activePage] || "default"} />
        }
      >
        {pages[activePage]}
      </Suspense>
    </Layout>
  );
}
