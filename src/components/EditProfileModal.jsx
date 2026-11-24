import { useState } from "react";
import { X, Check, Lock, AlertTriangle } from "lucide-react";
import { updateProfile } from "../services/socialService";
import { deleteAccount } from "../services/authService";

export default function EditProfileModal({ isOpen, user, onClose, onSave, onLogout }) {
  const [name, setName] = useState(user?.name || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [archetype, setArchetype] = useState(user?.archetype || "");
  const [primaryMedium, setPrimaryMedium] = useState(user?.primaryMedium || "");
  const [isPrivate, setIsPrivate] = useState(() => Boolean(user?.isPrivate));
  const [isSaving, setIsSaving] = useState(false);

  // 2-step Delete Account Modal state: 0 = closed, 1 = warning, 2 = type confirmation
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  if (!isOpen || !user) return null;

  const cleanHandle = (user?.handle || user?.username || "nrs").replace(/^@/, "").trim();
  const normalizedInput = deleteConfirmText.trim().replace(/^@/, "").toLowerCase();
  const isConfirmValid =
    normalizedInput === cleanHandle.toLowerCase() ||
    deleteConfirmText.trim().toUpperCase() === "DELETE";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    const updated = await updateProfile({
      name,
      bio,
      archetype,
      primaryMedium,
      isPrivate,
    });
    setIsSaving(false);
    onSave?.(updated);
    onClose();
  };

  const handleExecuteDelete = async () => {
    if (!isConfirmValid || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteAccount();
      onLogout?.();
      onClose();
      if (typeof window !== "undefined") {
        setTimeout(() => {
          window.location.href = window.location.pathname;
        }, 80);
      }
    } catch (err) {
      console.error("Account deletion failed:", err);
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
        <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto no-scrollbar rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--mv-border)] pb-4">
            <h3 className="text-base font-bold text-[var(--mv-text)]">
              Edit Profile
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] hover:bg-[var(--mv-bg)] hover:text-[var(--mv-text)] transition-colors cursor-pointer"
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
                className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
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
                className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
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
                className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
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
                className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors resize-none"
              />
            </div>

            {/* Account & Privacy Section */}
            <div className="pt-4 border-t border-[var(--mv-border)] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                Account & Privacy
              </h4>

              {/* Private Account Toggle */}
              <div className="flex items-center justify-between rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-bg)] p-3">
                <div className="pr-3">
                  <div className="flex items-center gap-1.5 font-bold text-[var(--mv-text)]">
                    <Lock className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                    <span>Private Account</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--mv-muted)] leading-tight">
                    When enabled, hides library, Taste Fusion, and Wrap from non-followers.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isPrivate}
                  onClick={() => setIsPrivate(!isPrivate)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    isPrivate ? "bg-[var(--mv-accent)]" : "bg-[var(--mv-border)]"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      isPrivate ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Delete Account Understated Link/Button */}
              <div className="pt-2 flex items-center justify-between text-xs">
                <span className="text-[11px] text-[var(--mv-muted)]">
                  Account Management
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText("");
                    setDeleteStep(1);
                  }}
                  className="text-xs text-[var(--mv-muted)] hover:text-red-500 transition-colors underline underline-offset-4 cursor-pointer"
                >
                  Delete Account
                </button>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--mv-border)]">
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-3 text-xs font-medium rounded-full border border-[var(--mv-border)] text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-1.5 h-7 px-3.5 text-xs font-medium rounded-full bg-[var(--mv-accent)] text-[var(--mv-active-text)] shadow-sm hover:scale-105 active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{isSaving ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* 2-Step Confirmation Modal for Delete Account */}
      {deleteStep > 0 && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 sm:p-6 shadow-2xl space-y-4">
            {deleteStep === 1 && (
              <>
                <div className="flex items-center justify-between border-b border-[var(--mv-border)]/60 pb-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-[var(--mv-muted)]" />
                    <h3 className="text-sm font-bold text-[var(--mv-text)]">
                      Delete 35mm Account?
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(0)}
                    className="grid h-7 w-7 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="text-xs text-[var(--mv-muted)] space-y-2 leading-relaxed">
                  <p>
                    Are you sure you want to permanently delete your account?
                  </p>
                  <p>
                    This will permanently erase your taste profile, logged titles, bookmarks, and friend connections. This action cannot be reversed.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--mv-border)]/60">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(0)}
                    className="h-7 px-3 text-xs font-medium rounded-full border border-[var(--mv-border)] text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-colors cursor-pointer"
                  >
                    Keep Account
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="h-7 px-3 text-xs font-medium rounded-full border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:bg-[var(--mv-card)] hover:border-[var(--mv-muted)] transition-colors cursor-pointer"
                  >
                    Proceed to Deletion
                  </button>
                </div>
              </>
            )}

            {deleteStep === 2 && (
              <>
                <div className="flex items-center justify-between border-b border-[var(--mv-border)]/60 pb-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-[var(--mv-muted)]" />
                    <h3 className="text-sm font-bold text-[var(--mv-text)]">
                      Confirm Account Deletion
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(0)}
                    className="grid h-7 w-7 place-items-center rounded-full border border-[var(--mv-border)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="text-xs text-[var(--mv-muted)] space-y-2 leading-relaxed">
                  <p>
                    To confirm permanent deletion, please type{" "}
                    <span className="font-mono font-bold text-[var(--mv-text)] select-all">
                      @{cleanHandle}
                    </span>{" "}
                    or{" "}
                    <span className="font-mono font-bold text-[var(--mv-text)] select-all">
                      DELETE
                    </span>{" "}
                    below:
                  </p>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder={`@${cleanHandle} or DELETE`}
                    autoFocus
                    className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-xs font-mono text-[var(--mv-text)] outline-none focus:border-red-500 transition-colors"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--mv-border)]/60">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    disabled={isDeleting}
                    className="h-7 px-3 text-xs font-medium rounded-full border border-[var(--mv-border)] text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!isConfirmValid || isDeleting}
                    onClick={handleExecuteDelete}
                    className="h-7 px-3.5 text-xs font-medium rounded-full bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isDeleting ? "Deleting..." : "Permanently Delete Account"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
