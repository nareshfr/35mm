import { Flame, X } from "lucide-react";
import { currentUser } from "../data/mockData";
import TasteMatchBar from "./TasteMatchBar";

export default function TasteFusionModal({ friend, onClose, onViewProfile }) {
  if (!friend) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-6 shadow-2xl sm:p-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
          aria-label="Close modal"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Fusion Header */}
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
          <Flame className="h-4 w-4" />
          <span>Taste Fusion Comparison</span>
        </div>

        <div className="mt-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold text-[var(--mv-text)] sm:text-2xl">
            {currentUser.name} & {friend.name}
          </h2>
          <span className="rounded-full bg-[var(--mv-accent-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--mv-accent-deep)]">
            {friend.archetype}
          </span>
        </div>

        {/* Dedicated Taste Match Bar Banner */}
        <div className="mt-5 rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-4 shadow-sm">
          <TasteMatchBar
            score={friend.tasteMatch}
            size="lg"
            affinity="Normalized Cosine Similarity Vector"
          />
          <p className="mt-2 text-xs text-[var(--mv-muted)]">
            Calculated across 4 media categories using rating frequency and genre enjoyment scores.
          </p>
        </div>

        {/* Comparative Genre Overlap */}
        <div className="mt-6 space-y-3">
          <h3 className="text-sm font-bold text-[var(--mv-text)]">
            Genre Overlap & Divergence
          </h3>

          <div className="space-y-2.5">
            <div className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-3">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-[var(--mv-text)]">Science Fiction</span>
                <span className="font-bold text-[var(--mv-accent-deep)]">
                  96% Mutual Love (High Alignment)
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full rounded-full bg-[var(--mv-border)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--mv-accent)] to-[var(--mv-accent-deep)]"
                  style={{ width: "96%" }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-3">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-[var(--mv-text)]">Psychological Thriller</span>
                <span className="font-bold text-[var(--mv-accent-deep)]">
                  89% Mutual Love (High Alignment)
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full rounded-full bg-[var(--mv-border)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--mv-accent)] to-[var(--mv-accent-deep)]"
                  style={{ width: "89%" }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-3">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-[var(--mv-text)]">Historical Drama</span>
                <span className="font-bold text-[var(--mv-muted)]">
                  54% Divergent (Contrasting Taste)
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full rounded-full bg-[var(--mv-border)]">
                <div
                  className="h-full rounded-full bg-[var(--mv-muted)] opacity-60"
                  style={{ width: "54%" }}
                />
              </div>
              <p className="mt-1 text-[11px] text-[var(--mv-muted)]">
                {friend.name} rates historical dramas much higher than you do.
              </p>
            </div>
          </div>
        </div>

        {/* Shared Favourites */}
        {Array.isArray(friend.sharedFavorites) && friend.sharedFavorites.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-bold text-[var(--mv-text)]">
              Mutual Top Titles
            </h3>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
              {friend.sharedFavorites.map((fav) => (
                <div key={fav.title} className="flex flex-col items-center text-center">
                  <img
                    src={fav.poster}
                    alt={fav.title}
                    onError={(e) => {
                      e.currentTarget.src =
                        "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=300&auto=format&fit=crop&q=80";
                    }}
                    className="h-24 w-16 rounded-xl border border-[var(--mv-border)] bg-stone-800 object-cover shadow-md"
                  />
                  <span className="mt-1.5 line-clamp-1 max-w-[5rem] text-[11px] font-semibold text-[var(--mv-text)]">
                    {fav.title}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-3">
          {onViewProfile && (
            <button
              type="button"
              onClick={() => {
                const fid = friend.id;
                onClose();
                onViewProfile(fid);
              }}
              className="rounded-full border border-[var(--mv-border)] px-5 py-2 text-xs font-semibold text-[var(--mv-text)] hover:bg-[var(--mv-accent-bg)]"
            >
              View Full Profile
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[var(--mv-accent)] px-5 py-2 text-xs font-semibold text-[var(--mv-active-text)] shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
