import { useState } from "react";
import { X, Check, Lock, AlertTriangle, Upload } from "lucide-react";
import { updateProfile } from "../services/socialService";
import { deleteAccount } from "../services/authService";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";

const BANNER_PRESETS = [
  { id: "blade-runner", label: "Blade Runner", url: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80" },
  { id: "nocturne", label: "Nocturne Fog", url: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=1200&auto=format&fit=crop&q=80" },
  { id: "solaris", label: "Solaris Orbit", url: "https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=1200&auto=format&fit=crop&q=80" },
  { id: "cinema-red", label: "Cinema Red", url: "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=1200&auto=format&fit=crop&q=80" },
  { id: "obsidian", label: "Obsidian Wave", url: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1200&auto=format&fit=crop&q=80" },
];

export default function EditProfileModal({ isOpen, user, onClose, onSave, onLogout }) {
  const [name, setName] = useState(user?.name || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [archetype, setArchetype] = useState(user?.archetype || "");
  const [primaryMedium, setPrimaryMedium] = useState(user?.primaryMedium || "");
  const [banner, setBanner] = useState(user?.banner || BANNER_PRESETS[0].url);
  const [bannerError, setBannerError] = useState("");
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
    const safeBanner = sanitizeImageUrl(banner);
    if (banner && banner.trim() && !safeBanner) {
      setBannerError("Banner URL must use https://, http://, or a valid raster image.");
      return;
    }
    setBannerError("");
    setIsSaving(true);
    const updated = await updateProfile({
      name,
      bio,
      archetype,
      primaryMedium,
      isPrivate,
      banner: safeBanner || BANNER_PRESETS[0].url,
    });
    setIsSaving(false);
    onSave?.(updated);
    onClose();
  };

  const handleBannerUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

    if (!ALLOWED_TYPES.includes(file.type)) {
      setBannerError("Please upload a JPEG, PNG, WebP, or GIF image.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_SIZE) {
      setBannerError("Image must be under 5 MB.");
      e.target.value = "";
      return;
    }

    setBannerError("");
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        const safe = sanitizeImageUrl(reader.result);
        if (safe) {
          setBanner(safe);
        } else {
          setBannerError("Invalid image format.");
        }
      }
    };
    reader.readAsDataURL(file);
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

            {/* Cover Banner Section */}
            <div className="pt-4 border-t border-[var(--mv-border)] space-y-3">
              <div className="flex items-center justify-between">
                <label className="block font-bold text-[var(--mv-text)]">
                  Cover Banner
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--mv-accent-deep)] hover:opacity-80 cursor-pointer transition-opacity">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload local</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleBannerUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Banner Live Preview */}
              <div className="relative h-24 w-full rounded-xl overflow-hidden border border-[var(--mv-border)] bg-black/40">
                <img
                  src={sanitizeImageUrl(banner) || BANNER_PRESETS[0].url}
                  alt="Banner preview"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end p-2.5">
                  <span className="text-[10px] text-white/80 font-medium">Preview</span>
                </div>
              </div>

              {/* Preset Thumbnails */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[var(--mv-muted)]">Presets:</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {BANNER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setBanner(preset.url)}
                      title={preset.label}
                      className={`relative h-10 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                        banner === preset.url
                          ? "border-[var(--mv-accent)] ring-2 ring-[var(--mv-accent)]/30"
                          : "border-[var(--mv-border)] hover:border-[var(--mv-text)]/40"
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom URL Input */}
              <div>
                <input
                  type="url"
                  placeholder="Or paste custom image URL..."
                  value={banner}
                  onChange={(e) => {
                    setBannerError("");
                    setBanner(e.target.value);
                  }}
                  className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-xs text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
                />
                {bannerError && (
                  <p role="alert" className="mt-1.5 text-[11px] font-medium text-rose-400">
                    {bannerError}
                  </p>
                )}
              </div>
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
