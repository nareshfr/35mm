import { useState, useEffect } from "react";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Library from "./pages/Library";
import Friends from "./pages/Friends";
import Galaxy from "./pages/Galaxy";
import Profile from "./pages/Profile";
import TasteFusion from "./pages/TasteFusion";
import WrapStudio from "./pages/WrapStudio";
import Login from "./pages/Login";
import {
  initAuthListener,
  subscribeAuth,
  getSession,
  logout,
} from "./services/authService";

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    if (typeof window !== "undefined") {
      return Boolean(getSession()) || sessionStorage.getItem("35mm-auth") === "true";
    }
    return false;
  });

  const [activePage, setActivePage] = useState("Home");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewedFriendId, setViewedFriendId] = useState(null);
  const [fusionFriendId, setFusionFriendId] = useState("f1");
  const [wrapUserId, setWrapUserId] = useState(null);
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
    setActivePage("Home");
  };

  const handleViewFriend = (id) => {
    setViewedFriendId(id);
    setActivePage("Profile");
  };

  // Wire custom event for navigating to friend profiles from anywhere
  useEffect(() => {
    const handleViewUserEvent = (e) => {
      if (e.detail?.id) {
        handleViewFriend(e.detail.id);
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
    if (friendId) {
      setFusionFriendId(friendId);
    }
    setActivePage("Taste Fusion");
  };

  const handleOpenWrap = (userId) => {
    setWrapUserId(userId || null);
    setActivePage("Wrap");
  };

  const handlePageChange = (page, params = {}) => {
    if (page === "Profile") {
      setViewedFriendId(null);
    }
    if (page === "Galaxy") {
      setGalaxyGenre(params?.genre || null);
    }
    setActivePage(page);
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
    Galaxy: <Galaxy initialGenre={galaxyGenre} />,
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
      searchQuery={searchQuery}
      onSearchChange={(value) => {
        setSearchQuery(value);
        if (value && !value.startsWith("/") && !value.startsWith("@")) {
          setActivePage("My Library");
        }
      }}
      onLogout={handleLogout}
      onViewUser={handleViewFriend}
    >
      {pages[activePage]}
    </Layout>
  );
}
