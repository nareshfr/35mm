import { useState } from "react";
import { X, Check, Lock, AlertTriangle, Upload, Film } from "lucide-react";
import { updateProfile, uploadProfileMedia } from "../services/socialService";
import { deleteAccount } from "../services/authService";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import { getWrapPrivacy, setWrapPrivacy } from "../services/wrapService";

const BANNER_PRESETS = [
  { id: "dune", label: "Dune: Arrakis", url: "https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5200bm.jpg" },
  { id: "arcane", label: "Arcane: Piltover", url: "https://image.tmdb.org/t/p/w1280/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg" },
  { id: "dark", label: "Dark: Winden", url: "https://image.tmdb.org/t/p/w1280/3jDXL4Xvj3AzDOF6UH1xeyHW8MH.jpg" },
  { id: "severance", label: "Severance: Lumon", url: "https://image.tmdb.org/t/p/w1280/ixgFmf1X59PUZam2qbAfskx2gQr.jpg" },
  { id: "edgerunners", label: "Night City", url: "https://image.tmdb.org/t/p/w1280/bknKZO7DWVYKeByuJMnGI46PFZg.jpg" },
  { id: "shogun", label: "Shōgun: Edo", url: "https://image.tmdb.org/t/p/w1280/bwSmgmd90hCWwqOKQYTEraeOZhJ.jpg" },
  { id: "chernobyl", label: "Chernobyl: 1986", url: "https://image.tmdb.org/t/p/w1280/900tHlUYUkp7Ol04XFSoAaEIXcT.jpg" },
  { id: "cinema-noir", label: "Cinema Projector", url: "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=1200&auto=format&fit=crop&q=80" },
];

export default function EditProfileModal({ isOpen, user, onClose, onSave, onLogout }) {
  const initialHandle = (user?.handle || user?.username || "nrs").replace(/^@/, "").toLowerCase();
  const [name, setName] = useState(user?.name || "");
  const [handle, setHandle] = useState(initialHandle);
  const [bio, setBio] = useState(user?.bio || "");
  const [archetype, setArchetype] = useState(user?.archetype || "");
  const [primaryMedium, setPrimaryMedium] = useState(user?.primaryMedium || "");
  const [avatar, setAvatar] = useState(user?.avatar || "");
  const [banner, setBanner] = useState(user?.banner || BANNER_PRESETS[0].url);
  const [avatarError, setAvatarError] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [isPrivate, setIsPrivate] = useState(() => Boolean(user?.isPrivate));
  const [wrapPublic, setWrapPublic] = useState(() =>
    user?.wrapPublic !== undefined ? Boolean(user.wrapPublic) : getWrapPrivacy()
  );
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
    const cleanNextHandle = handle.toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "");
    if (cleanNextHandle.length < 3) {
      setSaveError("Handle must be at least 3 characters (letters, numbers, underscores).");
      return;
    }

    const safeBanner = sanitizeImageUrl(banner);
    if (banner && banner.trim() && !safeBanner) {
      setBannerError("Banner URL must use https://, http://, or a valid raster image.");
      return;
    }

    setBannerError("");
    setSaveError("");
    setIsSaving(true);
    try {
      const updated = await updateProfile({
        name,
        handle: cleanNextHandle,
        bio,
        archetype,
        primaryMedium,
        avatar: sanitizeImageUrl(avatar) || user?.avatar,
        banner: safeBanner || BANNER_PRESETS[0].url,
        isPrivate,
        wrapPublic,
      });
      setWrapPrivacy(wrapPublic);
      setIsSaving(false);
      onSave?.(updated);
      onClose();
    } catch (err) {
      setIsSaving(false);
      setSaveError(err.message || "Failed to save profile changes.");
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

    if (!file.type?.startsWith("image/") || !ALLOWED_TYPES.includes(file.type)) {
      setAvatarError("Please upload a JPEG, PNG, WebP, or GIF image.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_SIZE) {
      setAvatarError("Avatar must be 5 MB or smaller.");
      e.target.value = "";
      return;
    }

    setAvatarError("");
    setIsUploadingMedia(true);
    try {
      const uploadedUrl = await uploadProfileMedia(file, "avatar");
      setAvatar(uploadedUrl);
    } catch (err) {
      setAvatarError(err.message || "Failed to upload avatar.");
      e.target.value = "";
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleBannerUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

    if (!file.type?.startsWith("image/") || !ALLOWED_TYPES.includes(file.type)) {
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
    setIsUploadingMedia(true);
    try {
      const uploadedUrl = await uploadProfileMedia(file, "banner");
      setBanner(uploadedUrl);
    } catch (err) {
      setBannerError(err.message || "Failed to upload banner.");
      e.target.value = "";
    } finally {
      setIsUploadingMedia(false);
    }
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
          window.history.replaceState({}, "", "/");
        }, 50);
      }
    } catch (err) {
      console.error("Account deletion failed:", err);
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
        <div className="relative w-full max-w-md md:max-w-3xl lg:max-w-4xl max-h-[90dvh] overflow-y-auto md:max-h-none md:overflow-visible no-scrollbar rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-5 md:p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--mv-border)] pb-3">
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6 items-start">
              {/* LEFT COLUMN: Identity & Bio */}
              <div className="space-y-3">
                {/* Avatar Row */}
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-bg)]/60 p-2.5">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--mv-border)] bg-black/40">
                    <img
                      src={
                        sanitizeImageUrl(avatar) ||
                        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80"
                      }
                      alt={name || "Avatar"}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block font-bold text-[var(--mv-text)]">
                        Avatar
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--mv-accent-deep)] hover:opacity-80 cursor-pointer transition-opacity">
                        <Upload className="h-3 w-3" />
                        <span>{isUploadingMedia ? "Uploading..." : "Upload avatar"}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleAvatarUpload}
                          disabled={isUploadingMedia}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {avatarError ? (
                      <p role="alert" className="text-[11px] font-medium text-rose-400 truncate" title={avatarError}>
                        {avatarError}
                      </p>
                    ) : (
                      <p className="text-[11px] text-[var(--mv-muted)]">
                        JPEG, PNG, WebP or GIF up to 5 MB
                      </p>
                    )}
                  </div>
                </div>

                {/* Display Name + Handle side-by-side */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[var(--mv-text)]">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1.5 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[var(--mv-text)]">
                      Handle
                    </label>
                    <div className="relative mt-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--mv-muted)]">
                        @
                      </span>
                      <input
                        type="text"
                        value={handle}
                        onChange={(e) =>
                          setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                        }
                        required
                        className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] pl-6 pr-3 py-1.5 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[var(--mv-text)]">
                    Taste Archetype
                  </label>
                  <input
                    type="text"
                    value={archetype}
                    onChange={(e) => setArchetype(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1.5 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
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
                    className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1.5 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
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
                    className="mt-1 w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1.5 text-sm text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors resize-none"
                  />
                </div>
              </div>

              {/* RIGHT COLUMN: Cover Banner & Account Privacy */}
              <div className="space-y-3 border-t md:border-t-0 md:border-l border-[var(--mv-border)]/70 pt-4 md:pt-0 md:pl-6">
                {/* Cover Banner Section */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-[var(--mv-text)]">
                      Cover Banner
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--mv-accent-deep)] hover:opacity-80 cursor-pointer transition-opacity">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{isUploadingMedia ? "Uploading..." : "Upload local"}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleBannerUpload}
                        disabled={isUploadingMedia}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Banner Live Preview */}
                  <div className="relative h-20 w-full rounded-xl overflow-hidden border border-[var(--mv-border)] bg-black/40">
                    <img
                      src={sanitizeImageUrl(banner) || BANNER_PRESETS[0].url}
                      alt="Banner preview"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end p-2">
                      <span className="text-[10px] text-white/80 font-medium">Preview</span>
                    </div>
                  </div>

                  {/* Curated Cinema Banner Presets */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {BANNER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setBanner(preset.url)}
                        title={preset.label}
                        className={`group relative h-10 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                          banner === preset.url
                            ? "border-[var(--mv-accent)] ring-2 ring-[var(--mv-accent)]/35"
                            : "border-[var(--mv-border)] hover:border-[var(--mv-text)]/40"
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-1.5 py-0.5 text-left opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="block truncate text-[9px] font-medium text-white/90">
                            {preset.label}
                          </span>
                        </div>
                      </button>
                    ))}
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
                      className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-1.5 text-xs text-[var(--mv-text)] outline-none focus:border-[var(--mv-accent)] transition-colors"
                    />
                    {bannerError && (
                      <p role="alert" className="mt-1 text-[11px] font-medium text-rose-400">
                        {bannerError}
                      </p>
                    )}
                  </div>
                </div>

                {/* Account & Privacy Section */}
                <div className="pt-2.5 border-t border-[var(--mv-border)] space-y-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--mv-muted)]">
                    Account & Privacy
                  </h4>

                  {/* Private Account Toggle */}
                  <div className="flex items-center justify-between rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2">
                    <div className="pr-3">
                      <div className="flex items-center gap-1.5 font-bold text-[var(--mv-text)]">
                        <Lock className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                        <span>Private Account</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[var(--mv-muted)] leading-tight">
                        Hide library, Taste Fusion & Wrap from non-followers.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isPrivate}
                      onClick={() => setIsPrivate(!isPrivate)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        isPrivate ? "bg-[var(--mv-accent)]" : "bg-[var(--mv-border)]"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          isPrivate ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Public 2026 Wrap Toggle */}
                  <div className="flex items-center justify-between rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2">
                    <div className="pr-3">
                      <div className="flex items-center gap-1.5 font-bold text-[var(--mv-text)]">
                        <Film className="h-3.5 w-3.5 text-[var(--mv-accent-deep)]" />
                        <span>Public 2026 Wrap</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[var(--mv-muted)] leading-tight">
                        Allow followers to view your yearly wrap reel and stats.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={wrapPublic}
                      onClick={() => setWrapPublic(!wrapPublic)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        wrapPublic ? "bg-[var(--mv-accent)]" : "bg-[var(--mv-border)]"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          wrapPublic ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Delete Account Understated Link/Button */}
                  <div className="pt-1 flex items-center justify-between text-xs">
                    <span className="text-[11px] text-[var(--mv-muted)]">
                      Account Management
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteConfirmText("");
                        setDeleteStep(1);
                      }}
                      className="text-[11px] text-[var(--mv-muted)] hover:text-red-500 transition-colors underline underline-offset-4 cursor-pointer"
                    >
                      Delete Account
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {saveError && (
              <p role="alert" className="text-[11px] font-medium text-rose-400">
                {saveError}
              </p>
            )}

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
