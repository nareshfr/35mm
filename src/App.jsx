import { useState, useEffect, Suspense, lazy } from "react";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import {
  initAuthListener,
  subscribeAuth,
  getSession,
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

function syncBrowserUrl(page, { friendId = null, wrapUserId = null, fusionFriendId = null } = {}) {
  if (typeof window === "undefined") return;
  if (window.location.search.includes("code=") || window.location.hash.includes("access_token=")) {
    return;
  }
  let targetPath = "/";
  if (page === "Profile") {
    targetPath = friendId ? `/u/${encodeURIComponent(String(friendId).replace(/^@/, ""))}` : "/profile";
  } else if (page === "Wrap") {
    targetPath = wrapUserId ? `/wrap/${encodeURIComponent(String(wrapUserId).replace(/^@/, ""))}` : "/wrap";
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
  if (window.location.pathname !== targetPath) {
    window.history.replaceState({}, "", targetPath);
  }
}

export default function App() {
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

  const handleLogin = () => {
    setIsAuthenticated(true);
    sessionStorage.setItem("35mm-auth", "true");
  };

  const handleSkipAuth = () => {
    setIsAuthenticated(true);
    sessionStorage.setItem("35mm-auth", "true");
  };

  const handleLogout = async () => {
    await logout();
    setIsAuthenticated(false);
    setViewedFriendId(null);
    setWrapUserId(null);
    setActivePage("Home");
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
    }
  };

  const handleViewFriend = (id) => {
    setViewedFriendId(id);
    setActivePage("Profile");
    syncBrowserUrl("Profile", { friendId: id });
  };

  // Sync URL on browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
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
    const cleanupSupabase = initAuthListener();
    const unsubAuth = subscribeAuth((session) => {
      const hasSession = Boolean(session) || sessionStorage.getItem("35mm-auth") === "true";
      setIsAuthenticated(hasSession);
    });
    const handleAuthEvent = () => {
      const isAuth = Boolean(getSession()) || sessionStorage.getItem("35mm-auth") === "true";
      setIsAuthenticated(isAuth);
    };
    const handleLogoutEvent = () => {
      setIsAuthenticated(false);
    };
    window.addEventListener("35mm:auth-changed", handleAuthEvent);
    window.addEventListener("35mm:logout", handleLogoutEvent);
    return () => {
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

  const handleOpenWrap = (userId) => {
    setWrapUserId(userId || null);
    setActivePage("Wrap");
    syncBrowserUrl("Wrap", { wrapUserId: userId || null });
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

  // Login Page
  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} onSkip={handleSkipAuth} />;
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
        initialFriendId={fusionFriendId}
        onBack={() => setActivePage("Friends")}
        onNavigate={handlePageChange}
        onViewFriend={handleViewFriend}
      />
    ),
    Wrap: (
      <WrapStudio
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

  return (
    <Layout
      activePage={activePage}
      onPageChange={handlePageChange}
      onOpenFusion={handleOpenFusion}
      onOpenWrap={handleOpenWrap}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      onLogout={handleLogout}
      onViewUser={handleViewFriend}
    >
      <Suspense
        fallback={
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-current/20 border-t-current opacity-60" />
          </div>
        }
      >
        {pages[activePage]}
      </Suspense>
    </Layout>
  );
}
