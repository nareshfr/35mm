import { useState, useEffect } from "react";
import { X, UserPlus, UserMinus, Check } from "lucide-react";
import {
  getFollowers,
  getFollowing,
  getMutualFollowers,
  followUser,
  unfollowUser,
} from "../services/socialService";

export default function SocialFollowModal({
  isOpen,
  initialTab = "followers",
  targetUser,
  onClose,
  onSelectUser,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [prevInitial, setPrevInitial] = useState(initialTab);
  const [usersList, setUsersList] = useState([]);
  const [hoveredUserId, setHoveredUserId] = useState(null);
  const [loadedKey, setLoadedKey] = useState("");

  if (prevInitial !== initialTab) {
    setPrevInitial(initialTab);
    setActiveTab(initialTab);
  }

  const currentKey = isOpen && targetUser ? `${activeTab}-${targetUser.id || targetUser.handle}` : "";
  const isLoading = isOpen && loadedKey !== currentKey;

  useEffect(() => {
    if (!isOpen || !targetUser) return;
    let active = true;

    let loader;
    if (activeTab === "mutuals") {
      loader = getMutualFollowers;
    } else if (activeTab === "following") {
      loader = getFollowing;
    } else {
      loader = getFollowers;
    }

    loader(targetUser.id || targetUser.handle).then((list) => {
      if (active) {
        setUsersList(list || []);
        setLoadedKey(`${activeTab}-${targetUser.id || targetUser.handle}`);
      }
    });

    return () => {
      active = false;
    };
  }, [isOpen, activeTab, targetUser]);

  if (!isOpen || !targetUser) return null;

  const handleToggleFollow = async (e, user) => {
    e.stopPropagation();

    // Optimistic toggle
    const willFollow = !user.isFollowing;
    setUsersList((prev) =>
      prev.map((u) => (u.id === user.id ? { ...u, isFollowing: willFollow } : u))
    );

    if (willFollow) {
      await followUser(user.id);
    } else {
      await unfollowUser(user.id);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--mv-border)] px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-[var(--mv-text)]">
              {targetUser.name}
            </h3>
            <p className="text-xs text-[var(--mv-muted)]">
              {targetUser.handle || targetUser.username}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] transition-colors hover:bg-[var(--mv-bg)] hover:text-[var(--mv-text)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className={`grid ${targetUser.isOwnProfile ? "grid-cols-2" : "grid-cols-3"} border-b border-[var(--mv-border)] bg-[var(--mv-bg)] text-xs font-bold`}>
          <button
            type="button"
            onClick={() => setActiveTab("followers")}
            className={`py-3 text-center transition-colors ${
              activeTab === "followers"
                ? "border-b-2 border-[var(--mv-accent)] text-[var(--mv-accent-deep)]"
                : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
            }`}
          >
            Followers
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("following")}
            className={`py-3 text-center transition-colors ${
              activeTab === "following"
                ? "border-b-2 border-[var(--mv-accent)] text-[var(--mv-accent-deep)]"
                : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
            }`}
          >
            Following
          </button>
          {!targetUser.isOwnProfile && (
            <button
              type="button"
              onClick={() => setActiveTab("mutuals")}
              className={`py-3 text-center transition-colors ${
                activeTab === "mutuals"
                  ? "border-b-2 border-[var(--mv-accent)] text-[var(--mv-accent-deep)]"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              Mutuals
            </button>
          )}
        </div>

        {/* List of Users */}
        <div className="flex-1 overflow-y-auto p-4 divide-y divide-[var(--mv-border)]">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-[var(--mv-muted)]">
              Loading {activeTab}...
            </div>
          ) : usersList.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--mv-muted)]">
              {activeTab === "mutuals" ? "No mutual connections yet." : `No ${activeTab} yet.`}
            </div>
          ) : (
            usersList.map((user) => {
              const isHovered = hoveredUserId === user.id;

              return (
                <div
                  key={user.id}
                  onClick={() => {
                    onClose();
                    onSelectUser?.(user.id);
                  }}
                  className="group flex cursor-pointer items-center justify-between gap-3 py-3 px-2 rounded-xl transition-colors hover:bg-[var(--mv-accent-bg)]/30"
                >
                  {/* Left: Avatar + Names */}
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={user.avatar}
                      alt={user.name}
                      className="h-10 w-10 shrink-0 rounded-full border border-[var(--mv-border)] object-cover shadow-xs"
                      onError={(e) => {
                        e.target.src =
                          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                      }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] group-hover:underline">
                          {user.name}
                        </span>
                        {user.tasteMatch && (
                          <span className="shrink-0 rounded-full border border-[var(--mv-accent)]/20 bg-[var(--mv-accent-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--mv-accent-deep)]">
                            {user.tasteMatch}% match
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[var(--mv-muted)]">
                        {user.handle}
                      </p>
                    </div>
                  </div>

                  {/* Right: Follow / Following Toggle Button */}
                  {!user.isOwnProfile && (
                    <button
                      type="button"
                      onClick={(e) => handleToggleFollow(e, user)}
                      onMouseEnter={() => setHoveredUserId(user.id)}
                      onMouseLeave={() => setHoveredUserId(null)}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-all shadow-xs active:scale-95 ${
                        user.isFollowing
                          ? isHovered
                            ? "border border-rose-500/40 bg-rose-500/15 text-rose-400"
                            : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)]"
                          : "bg-[var(--mv-accent)] text-[var(--mv-active-text)] hover:scale-105"
                      }`}
                    >
                      {user.isFollowing ? (
                        isHovered ? (
                          <span className="flex items-center gap-1">
                            <UserMinus className="h-3 w-3" />
                            Unfollow
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <Check className="h-3 w-3 text-emerald-500" />
                            Following
                          </span>
                        )
                      ) : (
                        <span className="flex items-center gap-1">
                          <UserPlus className="h-3 w-3" />
                          Follow
                        </span>
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
