import { useState } from "react";
import { X, Check } from "lucide-react";
import { updateProfile } from "../services/socialService";

export default function EditProfileModal({ isOpen, user, onClose, onSave }) {
  const [name, setName] = useState(user?.name || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [archetype, setArchetype] = useState(user?.archetype || "");
  const [primaryMedium, setPrimaryMedium] = useState(user?.primaryMedium || "");
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    const updated = await updateProfile({
      name,
      bio,
      archetype,
      primaryMedium,
    });
    setIsSaving(false);
    onSave?.(updated);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--mv-border)] pb-4">
          <h3 className="text-base font-bold text-[var(--mv-text)]">
            Edit Profile
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] hover:bg-[var(--mv-bg)] hover:text-[var(--mv-text)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          <div>
            <label className="block font-bold text-[var(--mv-text)]">
              Display Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)]"
            />
          </div>

          <div>
            <label className="block font-bold text-[var(--mv-text)]">
              Taste Archetype
            </label>
            <input
              type="text"
              value={archetype}
              onChange={(e) => setArchetype(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)]"
            />
          </div>

          <div>
            <label className="block font-bold text-[var(--mv-text)]">
              Primary Medium
            </label>
            <input
              type="text"
              value={primaryMedium}
              onChange={(e) => setPrimaryMedium(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)]"
            />
          </div>

          <div>
            <label className="block font-bold text-[var(--mv-text)]">
              Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--mv-border)] px-4 py-2 font-semibold text-[var(--mv-text)] hover:bg-[var(--mv-bg)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-1.5 rounded-full bg-[var(--mv-accent)] px-5 py-2 font-bold text-[var(--mv-active-text)] shadow-sm hover:scale-105 active:scale-95 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>{isSaving ? "Saving..." : "Save Changes"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
