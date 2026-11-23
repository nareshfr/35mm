import { useState, useEffect, useMemo } from "react";
import {
  Search,
  Flame,
  Sparkles,
  X,
} from "lucide-react";
import {
  getSocialDirectory,
  followUser,
  unfollowUser,
  subscribeSocial,
} from "../services/socialService";
import { openMediaDetail } from "../services/mediaDetails";
import TasteFusionModal from "../components/TasteFusionModal";

export default function Friends({ onViewFriend, onNavigate, onOpenFusion }) {
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState("all"); // 'all' | 'following' | 'suggested'
  const [activeFusion, setActiveFusion] = useState(null);
  const [hoveredFollowId, setHoveredFollowId] = useState(null);
  const [directory, setDirectory] = useState({
    following: [],
    suggested: [],
    all: [],
  });

  useEffect(() => {
    let active = true;

    const load = () => {
      getSocialDirectory().then((data) => {
        if (active && data) {
          setDirectory(data);
        }
      });
    };

    load();
    const unsubscribe = subscribeSocial(load);

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleToggleFollow = async (person) => {
    if (!person?.id) return;
    const wasFollowing = person.isFollowing;

    // Optimistically update directory so cards smoothly transition sections
    setDirectory((prev) => {
      const updatedPerson = {
        ...person,
        isFollowing: !wasFollowing,
        isMutual: !wasFollowing && person.followsYou,
      };

      if (wasFollowing) {
        return {
          following: prev.following.filter((u) => u.id !== person.id),
          suggested: [updatedPerson, ...prev.suggested.filter((u) => u.id !== person.id)],
          all: prev.all.map((u) => (u.id === person.id ? updatedPerson : u)),
        };
      } else {
        return {
          following: [...prev.following.filter((u) => u.id !== person.id), updatedPerson],
          suggested: prev.suggested.filter((u) => u.id !== person.id),
          all: prev.all.map((u) => (u.id === person.id ? updatedPerson : u)),
        };
      }
    });

    if (wasFollowing) {
      await unfollowUser(person.id);
    } else {
      await followUser(person.id);
    }
  };

  const filteredFollowing = useMemo(() => {
    if (!search.trim()) return directory.following;
    const q = search.toLowerCase();
    return directory.following.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        (u.archetype && u.archetype.toLowerCase().includes(q)) ||
        (u.topGenres && u.topGenres.some((g) => g.toLowerCase().includes(q)))
    );
  }, [directory.following, search]);

  const filteredSuggested = useMemo(() => {
    if (!search.trim()) return directory.suggested;
    const q = search.toLowerCase();
    return directory.suggested.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        (u.archetype && u.archetype.toLowerCase().includes(q)) ||
        (u.topGenres && u.topGenres.some((g) => g.toLowerCase().includes(q)))
    );
  }, [directory.suggested, search]);

  const circleItems = useMemo(() => {
    const followed =
      directory.following && directory.following.length > 0
        ? directory.following
        : directory.all;

    const list = [];
    const seenTitles = new Set();

    followed.forEach((friend) => {
      const friendFirstName = friend.name ? friend.name.split(" ")[0] : "Friend";
      const friendAvatar = friend.avatar;

      const candidates = [
        ...(Array.isArray(friend.library) ? friend.library : []),
        ...(Array.isArray(friend.favorites) ? friend.favorites : []),
        ...(Array.isArray(friend.sharedFavorites) ? friend.sharedFavorites : []),
      ];

      candidates.forEach((media) => {
        const rating = Number(media.rating || media.userRating || media.friendRating || 4.5);
        if (rating < 4.5) return;

        const key = (media.title || "").toLowerCase().trim();
        if (!key || seenTitles.has(key)) return;

        seenTitles.add(key);
        list.push({
          ...media,
          friendName: friendFirstName,
          friendAvatar,
          friendRating: rating,
        });
      });
    });

    list.sort((a, b) => b.friendRating - a.friendRating);
    return list.slice(0, 10);
  }, [directory.following, directory.all]);

  const getConnectionContext = (person) => {
    if (person.isFollowing) return null;

    const friends = person.mutualFriends || [];
    let friendText = "";
    if (friends.length === 1) {
      friendText = `Followed by ${friends[0].name}`;
    } else if (friends.length === 2) {
      friendText = `Followed by ${friends[0].name} & ${friends[1].name}`;
    } else if (friends.length > 2) {
      friendText = `Followed by ${friends[0].name} & ${friends.length - 1} others`;
    }

    if (person.followsYou && friendText) {
      return `Follows you · ${friendText}`;
    }
    if (person.followsYou) {
      return "Follows you";
    }
    if (friendText) {
      return friendText;
    }
    return "Suggested for you";
  };

  const renderPersonCard = (person) => {
    const connectionContext = getConnectionContext(person);
    const isHovered = hoveredFollowId === person.id;

    return (
      <article
        key={person.id}
        onClick={() => onViewFriend?.(person.id)}
        className="group relative flex cursor-pointer flex-col justify-between rounded-xl md:rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-3 md:p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--mv-accent)] hover:shadow-md lg:col-span-4 w-full min-w-0"
      >
        {/* MOBILE VIEW (< md): Ultra-compact editorial list row (~72px height) */}
        <div className="flex md:hidden items-center justify-between gap-3 w-full">
          {/* Left: 44px Avatar + Name on line 1, @handle · 94% on line 2 */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative shrink-0">
              <img
                src={person.avatar}
                alt={person.name}
                className="h-11 w-11 rounded-xl border border-[var(--mv-border)] object-cover shadow-xs"
                onError={(e) => {
                  e.currentTarget.src =
                    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                }}
              />
            </div>

            <div className="min-w-0">
              {/* Line 1: Name without Mutual badge to allow full name */}
              <h3 className="truncate text-sm font-bold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                {person.name}
              </h3>

              {/* Line 2: @handle · 94% (crimson tabular-nums, without redundant "Match") */}
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs">
                <span className="truncate text-[11px] text-[var(--mv-muted)]">
                  {person.handle}
                </span>
                <span className="text-[var(--mv-muted)]/50 text-[10px]">·</span>
                <span className="shrink-0 font-bold text-[#E58498] tabular-nums text-xs">
                  {person.tasteMatch}%
                </span>
              </div>
            </div>
          </div>

          {/* Right: Tightened Following / + Follow pill (h-8 px-2.5 text-xs) + compact circular icon-only Taste Fusion button (w-8 h-8, Flame icon) */}
          <div className="flex items-center gap-2 shrink-0">
            {person.isFollowing ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2.5 text-xs font-semibold text-[var(--mv-text)] hover:border-rose-400 active:scale-95 transition-all shrink-0"
              >
                Following
              </button>
            ) : person.followsYou ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-8 rounded-full bg-[var(--mv-accent)] px-2.5 text-xs font-semibold text-[var(--mv-active-text)] shadow-xs hover:opacity-90 active:scale-95 transition-all shrink-0"
              >
                Follow Back
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleFollow(person);
                }}
                className="h-8 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2.5 text-xs font-semibold text-[var(--mv-text)] hover:border-[var(--mv-accent)] hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] active:scale-95 transition-all shrink-0"
              >
                + Follow
              </button>
            )}

            <button
              type="button"
              title="Taste Fusion"
              aria-label="Taste Fusion"
              onClick={(e) => {
                e.stopPropagation();
                if (onOpenFusion) {
                  onOpenFusion(person.id);
                } else if (onNavigate) {
                  onNavigate("Taste Fusion");
                } else {
                  setActiveFusion(person);
                }
              }}
              className="h-8 w-8 rounded-full border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] flex items-center justify-center text-[var(--mv-accent-deep)] shadow-xs hover:brightness-105 active:scale-95 transition-all shrink-0 cursor-pointer"
            >
              <Flame className="h-4 w-4 fill-[var(--mv-accent-deep)]" />
            </button>
          </div>
        </div>

        {/* DESKTOP VIEW (md:flex): Unchanged 3-column card grid */}
        <div className="hidden md:flex flex-col justify-between flex-1">
          <div>
            {/* Top Row: Avatar + Name + Handle + Action Button */}
            <div className="flex items-start justify-between gap-2.5 min-w-0">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative shrink-0">
                  <img
                    src={person.avatar}
                    alt={person.name}
                    className="h-11 w-11 rounded-xl border border-[var(--mv-border)] object-cover shadow-xs"
                    onError={(e) => {
                      e.currentTarget.src =
                        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80";
                    }}
                  />
                </div>

                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-[var(--mv-text)] transition-colors group-hover:text-[var(--mv-accent-deep)]">
                    {person.name}
                  </h3>
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="truncate text-[11px] text-[var(--mv-muted)]">
                      {person.handle}
                    </span>
                    {person.isMutual && (
                      <span className="rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mv-accent-deep)]">
                        Mutual
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Follow Pill Button */}
              <div className="shrink-0">
                {person.isFollowing ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    onMouseEnter={() => setHoveredFollowId(person.id)}
                    onMouseLeave={() => setHoveredFollowId(null)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-all active:scale-95 ${
                      isHovered
                        ? "border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                        : "border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-rose-400"
                    }`}
                  >
                    {isHovered ? "Unfollow" : "Following"}
                  </button>
                ) : person.followsYou ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    className="rounded-full bg-[var(--mv-accent)] px-3 py-1 text-xs font-semibold text-[var(--mv-active-text)] shadow-xs transition-all hover:opacity-90 active:scale-95"
                  >
                    Follow Back
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFollow(person);
                    }}
                    className="rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1 text-xs font-semibold text-[var(--mv-text)] transition-all hover:border-[var(--mv-accent)] hover:bg-[var(--mv-accent-bg)] hover:text-[var(--mv-accent-deep)] active:scale-95"
                  >
                    + Follow
                  </button>
                )}
              </div>
            </div>

            {/* Context / Archetype Line */}
            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs min-w-0">
              <span className="inline-flex min-w-0 items-center gap-1 rounded-md border border-[var(--mv-border)] bg-[var(--mv-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mv-accent-deep)]">
                <Sparkles className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{person.archetype}</span>
              </span>
              {connectionContext && (
                <span className="truncate text-[11px] text-[var(--mv-muted)]">
                  {connectionContext}
                </span>
              )}
            </div>

            {/* Taste Match Strip (no inner box) */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--mv-text)] tabular-nums">
                  {person.tasteMatch}% Match
                </span>
                <span className="truncate text-xs text-[var(--mv-muted)]">
                  {person.topGenres?.slice(0, 2).join(" · ")}
                </span>
              </div>
              <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[var(--mv-border)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--mv-accent)] to-[var(--mv-accent-deep)] transition-all duration-300"
                  style={{ width: `${person.tasteMatch}%` }}
                />
              </div>
            </div>
          </div>

          {/* Bottom Row: Shared posters + Taste Fusion pill button */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mv-border)]/60 pt-3">
            <div className="flex items-center gap-2 min-w-0">
              {person.sharedFavorites && person.sharedFavorites.length > 0 ? (
                <div className="flex -space-x-1.5 overflow-hidden">
                  {person.sharedFavorites.slice(0, 4).map((fav) => (
                    <img
                      key={fav.title}
                      src={fav.poster}
                      alt={fav.title}
                      title={fav.title}
                      className="inline-block h-8 w-6 rounded-md border border-[var(--mv-card)] object-cover shadow-xs"
                      onError={(e) => {
                        e.currentTarget.src =
                          "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
                      }}
                    />
                  ))}
                </div>
              ) : (
                <div className="h-8 w-6 rounded-md border border-dashed border-[var(--mv-border)]" />
              )}
              <span className="text-[11px] font-medium text-[var(--mv-muted)] tabular-nums truncate">
                {person.sharedFavorites?.length ?? 0} shared
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onOpenFusion) {
                  onOpenFusion(person.id);
                } else if (onNavigate) {
                  onNavigate("Taste Fusion");
                } else {
                  setActiveFusion(person);
                }
              }}
              className="flex items-center gap-1.5 rounded-full border border-[var(--mv-accent)]/30 bg-[var(--mv-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--mv-accent-deep)] shadow-xs transition-all hover:brightness-105 active:scale-95 shrink-0"
            >
              <Flame className="h-3.5 w-3.5 fill-[var(--mv-accent-deep)]" />
              <span>Taste Fusion</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-hidden px-4 pb-32 md:pb-12">
      {/* 1. Header & Controls */}
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--mv-text)] sm:text-3xl">
            Friends
          </h1>
        </div>

        {/* Compact Single-line Underline Tabs + Desktop Search */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--mv-border)]/40 pb-2">
          <div className="flex items-center gap-5 sm:gap-6 overflow-x-auto no-scrollbar whitespace-nowrap">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors outline-none focus:outline-none shrink-0 ${
                filterTab === "all"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>All</span>
              {filterTab === "all" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("following")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors outline-none focus:outline-none shrink-0 ${
                filterTab === "following"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>Following ({directory.following.length})</span>
              {filterTab === "following" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("suggested")}
              className={`relative pb-2 text-xs sm:text-sm font-semibold transition-colors outline-none focus:outline-none shrink-0 ${
                filterTab === "suggested"
                  ? "text-[var(--mv-text)] font-bold"
                  : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
              }`}
            >
              <span>Suggested ({directory.suggested.length})</span>
              {filterTab === "suggested" && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--mv-accent)] rounded-full" />
              )}
            </button>
          </div>

          {/* Desktop Search Bar (hidden on mobile since global header now handles @ search) */}
          <div className="hidden md:flex mv-glass min-h-9 w-60 items-center gap-2 rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)] px-3 py-1 shadow-xs shrink-0">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--mv-muted)]" />
            <input
              type="search"
              placeholder="Search friends..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border-0 bg-transparent text-xs text-[var(--mv-text)] outline-none placeholder:text-[var(--mv-muted)]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. From Your Circle Strip */}
      {circleItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                From Your Circle
              </h2>
              <p className="text-[11px] text-[var(--mv-muted)]">
                Recent high-rated logs from friends you follow.
              </p>
            </div>
          </div>

          <div className="relative max-w-full">
            <div className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-2 pr-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {circleItems.map((item) => (
                <article
                  key={`circle-${item.id || item.title}-${item.friendName}`}
                  onClick={() => openMediaDetail(item)}
                  className="group relative flex w-[120px] sm:w-[136px] shrink-0 cursor-pointer snap-start flex-col"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#181619] shadow-xs">
                    <img
                      src={item.poster}
                      alt={item.title}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src =
                          "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80";
                      }}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  </div>

                  <div className="mt-2 flex flex-col">
                    <h4 className="line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[var(--mv-accent-deep)] transition-colors">
                      {item.title}
                    </h4>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--mv-muted)]">
                      <img
                        src={item.friendAvatar}
                        alt={item.friendName}
                        className="h-3.5 w-3.5 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
                      />
                      <span className="truncate">{item.friendName}</span>
                      <span className="text-[var(--mv-muted)]/40">·</span>
                      <span className="font-medium text-amber-500 shrink-0">
                        {Number(item.friendRating).toFixed(1)}★
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Sectioned Social Content */}
      <div className="space-y-8">
        {/* Section 1: Following */}
        {(filterTab === "all" || filterTab === "following") &&
          filteredFollowing.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                FOLLOWING · {filteredFollowing.length}
              </h2>
              <div className="flex flex-col gap-2 md:grid md:grid-cols-2 lg:grid-cols-12 md:gap-4 w-full">
                {filteredFollowing.map((person) => renderPersonCard(person))}
              </div>
            </section>
          )}

        {/* Section 2: Mutuals & Suggested */}
        {(filterTab === "all" || filterTab === "suggested") &&
          filteredSuggested.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                MUTUALS & SUGGESTED · {filteredSuggested.length}
              </h2>
              <div className="flex flex-col gap-2 md:grid md:grid-cols-2 lg:grid-cols-12 md:gap-4 w-full">
                {filteredSuggested.map((person) => renderPersonCard(person))}
              </div>
            </section>
          )}

        {/* Minimal Empty State if zero results match across both sections */}
        {filteredFollowing.length === 0 && filteredSuggested.length === 0 && (
          <div className="rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-12 text-center shadow-xs">
            <Search className="mx-auto h-8 w-8 text-[var(--mv-muted)]" />
            <h3 className="mt-3 text-sm font-bold text-[var(--mv-text)]">
              {search
                ? `No people found matching "${search}"`
                : "No people in this category"}
            </h3>
            <p className="mt-1 text-xs text-[var(--mv-muted)]">
              {search
                ? "Try searching for a different username, handle, archetype, or genre."
                : "Switch filter tabs to explore more community members and mutual connections."}
            </p>
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-4 rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)]"
              >
                Clear Search
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3. Taste Fusion Modal */}
      {activeFusion && (
        <TasteFusionModal
          friend={activeFusion}
          onClose={() => setActiveFusion(null)}
          onViewProfile={(id) => {
            setActiveFusion(null);
            onViewFriend?.(id);
          }}
        />
      )}
    </div>
  );
}
