import { useState, useEffect } from "react";
import {
  X,
  Check,
  Lock,
  AlertTriangle,
  Camera,
  Film,
  Sun,
  Moon,
  LogOut,
  FolderInput,
} from "lucide-react";
import { updateProfile, uploadProfileMedia } from "../services/socialService";
import { deleteAccount } from "../services/authService";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import { getWrapPrivacy, setWrapPrivacy } from "../services/wrapService";
import { DEFAULT_AVATAR_PRESETS } from "../utils/defaultAvatars";
import ImportLibraryModal from "./ImportLibraryModal";

// Drop custom banner entries from `public/banners/` here (e.g. { id: "b1", label: "Grain", url: "/banners/grain.jpg" })
const CUSTOM_BANNERS = [];

export default function EditProfileModal({ isOpen, user, onClose, onSave, onLogout }) {
  const [theme, setTheme] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mv-theme");
      if (saved === "dark" || saved === "light") return saved;
      const attr = document.documentElement.getAttribute("data-theme");
      if (attr === "dark" || attr === "light") return attr;
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return "dark";
  });

  const [font, setFont] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mv-font");
      if (saved === "helvetica" || saved === "babygirl") return saved;
    }
    return "helvetica";
  });

  useEffect(() => {
    const handleExternalTheme = (e) => {
      const next = e?.detail;
      if (next === "dark" || next === "light") {
        setTheme(next);
      }
    };
    const handleExternalFont = (e) => {
      const next = e?.detail;
      if (next === "helvetica" || next === "babygirl") {
        setFont(next);
      }
    };
    window.addEventListener("mv-theme-changed", handleExternalTheme);
    window.addEventListener("mv-font-changed", handleExternalFont);
    return () => {
      window.removeEventListener("mv-theme-changed", handleExternalTheme);
      window.removeEventListener("mv-font-changed", handleExternalFont);
    };
  }, []);

  const handleFontChange = (nextFont) => {
    setFont(nextFont);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-font", nextFont);
      if (nextFont === "babygirl" && "fonts" in document) {
        Promise.all([
          document.fonts.load('1em "212 Baby Girl"'),
          document.fonts.load('1em "SF Pro Display"'),
        ]).catch(() => {});
      }
    }
    if (typeof window !== "undefined") {
      localStorage.setItem("mv-font", nextFont);
      window.dispatchEvent(new CustomEvent("mv-font-changed", { detail: nextFont }));
    }
  };

  const handleThemeChange = (nextTheme) => {
    setTheme(nextTheme);
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.setAttribute("data-theme", nextTheme);
      if (nextTheme === "dark") {
        root.classList.add("dark");
      } else {
        root.classList.remove("dark");
      }
    }
    if (typeof window !== "undefined") {
      localStorage.setItem("mv-theme", nextTheme);
      window.dispatchEvent(new CustomEvent("mv-theme-changed", { detail: nextTheme }));
    }
  };

  const initialHandle = (user?.handle || user?.username || "").replace(/^@/, "").toLowerCase();
  const [name, setName] = useState(user?.name || "");
  const [handle, setHandle] = useState(initialHandle);
  const [bio, setBio] = useState(user?.bio || "");
  const [archetype, setArchetype] = useState(user?.archetype || "");
  const [avatar, setAvatar] = useState(user?.avatar || "");
  const [banner, setBanner] = useState(user?.banner || "");
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [isPrivate, setIsPrivate] = useState(() => Boolean(user?.isPrivate));
  const [wrapPublic, setWrapPublic] = useState(() =>
    user?.wrapPublic !== undefined ? Boolean(user.wrapPublic) : getWrapPrivacy()
  );
  const [isSaving, setIsSaving] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  // 2-step Delete Account Modal state: 0 = closed, 1 = warning, 2 = type confirmation
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !showImportModal) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, showImportModal]);

  if (!isOpen || !user) return null;

  const cleanHandle = (user?.handle || user?.username || "").replace(/^@/, "").trim();
  const normalizedInput = deleteConfirmText.trim().replace(/^@/, "").toLowerCase();
  const isConfirmValid =
    normalizedInput === cleanHandle.toLowerCase() ||
    deleteConfirmText.trim().toUpperCase() === "DELETE";

  const safeBannerUrl = sanitizeImageUrl(banner);
  const safeAvatarUrl = sanitizeImageUrl(avatar);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanNextHandle = handle.toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "");
    if (cleanNextHandle.length < 3) {
      setSaveError("Handle must be at least 3 characters (letters, numbers, underscores).");
      return;
    }

    setBannerError("");
    setSaveError("");
    setIsSaving(true);
    try {
      const updated = await updateProfile({
        name: name.trim(),
        handle: cleanNextHandle,
        bio: bio.trim(),
        archetype: archetype.trim(),
        avatar: safeAvatarUrl || user?.avatar || "",
        banner: safeBannerUrl || user?.banner || "",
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
    const MAX_SIZE = 5 * 1024 * 1024;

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
    const MAX_SIZE = 5 * 1024 * 1024;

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
      setBannerImgFailed(false);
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
      {/* Import Library Modal (layered above EditProfile modal) */}
      <ImportLibraryModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
      />
      <div
        data-lenis-prevent
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      >
        <div
          data-lenis-prevent
          onClick={(e) => e.stopPropagation()}
          className="relative flex flex-col max-w-lg w-full max-h-[88dvh] overflow-hidden rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] shadow-2xl"
        >
          <form onSubmit={handleSubmit} className="flex flex-1 min-h-0 flex-col">
            <div
              data-lenis-prevent
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
            >
              {/* Top Full-Bleed Cover Banner */}
              <div className="relative h-32 sm:h-36 w-full overflow-hidden bg-gradient-to-br from-[#1c1318] via-[#120d10] to-[#0a0809]">
            {safeBannerUrl && !bannerImgFailed && (
              <img
                src={safeBannerUrl}
                alt="Cover banner"
                className="h-full w-full object-cover"
                onError={() => setBannerImgFailed(true)}
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/35" />

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-black/50 text-white/90 backdrop-blur-md transition-colors hover:bg-black/75 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Upload Banner Pill */}
            <label className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition-all hover:bg-black/80 cursor-pointer">
              <Camera className="h-3.5 w-3.5" />
              <span>{isUploadingMedia ? "Uploading..." : "Upload banner"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleBannerUpload}
                disabled={isUploadingMedia}
                className="hidden"
              />
            </label>
          </div>

          {/* Overlapping Avatar + Compact Default Swatches */}
          <div className="relative z-10 -mt-9 px-5 flex items-end justify-between gap-3">
            <label
              title="Upload avatar"
              className="group relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full border-4 border-[var(--mv-card)] bg-zinc-900 shadow-lg cursor-pointer"
            >
              {safeAvatarUrl ? (
                <img
                  src={safeAvatarUrl}
                  alt={name || "Avatar"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#e11d48]/15 text-lg font-bold text-[#e11d48]">
                  {(name || cleanHandle || "?")[0]?.toUpperCase()}
                </div>
              )}
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-4 w-4 text-white" />
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarUpload}
                disabled={isUploadingMedia}
                className="hidden"
              />
            </label>

            {/* Compact Default 35mm Avatar Swatches */}
            <div className="flex items-center gap-1.5 pb-1">
              {DEFAULT_AVATAR_PRESETS.map((preset) => {
                const isSelected = avatar === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setAvatarError("");
                      setAvatar(preset.url);
                    }}
                    title={preset.label}
                    aria-label={preset.label}
                    className={`h-7 w-7 shrink-0 overflow-hidden rounded-full transition-all cursor-pointer ${
                      isSelected
                        ? "ring-2 ring-[#e11d48] ring-offset-1 ring-offset-[var(--mv-card)] scale-105"
                        : "opacity-75 hover:opacity-100 ring-1 ring-[var(--mv-border)]"
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Custom Banners Strip (hidden when empty) */}
          {CUSTOM_BANNERS.length > 0 && (
            <div className="px-5 pt-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {CUSTOM_BANNERS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setBannerImgFailed(false);
                    setBanner(preset.url);
                  }}
                  title={preset.label}
                  className={`h-9 w-16 shrink-0 overflow-hidden rounded-lg border transition-all cursor-pointer ${
                    banner === preset.url
                      ? "border-[#e11d48] ring-1 ring-[#e11d48]/50"
                      : "border-[var(--mv-border)] opacity-80 hover:opacity-100"
                  }`}
                >
                  <img src={preset.url} alt={preset.label} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {(avatarError || bannerError) && (
            <div className="px-5 pt-2">
              <p role="alert" className="text-[11px] font-medium text-rose-500">
                {avatarError || bannerError}
              </p>
            </div>
          )}

              <div className="px-5 pt-4 pb-5 space-y-4 text-xs">
            {/* Row 1: Display Name + @handle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--mv-muted)] mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={60}
                  className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] outline-none focus:border-[#e11d48]/60 transition-colors"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--mv-muted)] mb-1">
                  Handle
                </label>
                <div className="relative flex items-center rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 focus-within:border-[#e11d48]/60 transition-colors">
                  <span className="text-sm font-medium text-[var(--mv-muted)] select-none">@</span>
                  <input
                    type="text"
                    value={handle}
                    onChange={(e) =>
                      setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                    }
                    required
                    maxLength={24}
                    className="w-full bg-transparent p-0 text-sm text-[var(--mv-text)] outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Row 2: Taste Archetype (optional) */}
            <div>
              <label className="block text-[11px] font-semibold text-[var(--mv-muted)] mb-1">
                Taste Archetype <span className="font-normal opacity-70">(optional)</span>
              </label>
              <input
                type="text"
                value={archetype}
                onChange={(e) => setArchetype(e.target.value)}
                placeholder="Leave blank to auto-detect from your library"
                maxLength={50}
                className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] placeholder-[var(--mv-muted)]/60 outline-none focus:border-[#e11d48]/60 transition-colors"
              />
            </div>

            {/* Row 3: Bio */}
            <div>
              <label className="block text-[11px] font-semibold text-[var(--mv-muted)] mb-1">
                Bio
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={240}
                placeholder="Tell people what you watch, read, and revisit..."
                className="w-full rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] px-3 py-2 text-sm text-[var(--mv-text)] placeholder-[var(--mv-muted)]/60 outline-none focus:border-[#e11d48]/60 transition-colors resize-none"
              />
            </div>

            {/* Inline Appearance Row */}
            <div className="flex items-center justify-between py-2 border-y border-[var(--mv-border)]/60">
              <span className="text-xs font-semibold text-[var(--mv-text)]">
                Appearance
              </span>
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] p-0.5">
                <button
                  type="button"
                  onClick={() => handleThemeChange("dark")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer outline-none focus:outline-none focus-visible:outline-none ${
                    theme === "dark"
                      ? "bg-[#e11d48] text-white shadow-2xs"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Moon className="h-3 w-3" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeChange("light")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer outline-none focus:outline-none focus-visible:outline-none ${
                    theme === "light"
                      ? "bg-[#e11d48] text-white shadow-2xs"
                      : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                  }`}
                >
                  <Sun className="h-3 w-3" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            {/* Inline Font Row */}
            <div className="flex items-center justify-between py-2 border-b border-[var(--mv-border)]/60">
              <span className="text-xs font-semibold text-[var(--mv-text)]">
                Font
              </span>
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--mv-border)] bg-[var(--mv-bg)] p-0.5">
                {[
                  { id: "helvetica", label: "Helvetica Neue" },
                  { id: "babygirl", label: "212 + SF Pro" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleFontChange(opt.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer outline-none focus:outline-none focus-visible:outline-none ${
                      font === opt.id
                        ? "bg-[#e11d48] text-white shadow-2xs"
                        : "text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
                    }`}
                  >
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Flat Privacy Toggle Rows */}
            <div className="divide-y divide-[var(--mv-border)]/50">
              <div className="flex items-center justify-between py-2">
                <div className="pr-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--mv-text)]">
                    <Lock className="h-3.5 w-3.5 text-[var(--mv-muted)]" />
                    <span>Private Account</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--mv-muted)]">
                    Hide library, Taste Fusion & Wrap from non-followers.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPrivate}
                  onClick={() => setIsPrivate(!isPrivate)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                    isPrivate ? "bg-[#e11d48]" : "bg-[var(--mv-border)]"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${
                      isPrivate ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between py-2">
                <div className="pr-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--mv-text)]">
                    <Film className="h-3.5 w-3.5 text-[var(--mv-muted)]" />
                    <span>Public 2026 Wrap</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--mv-muted)]">
                    Allow followers to view your yearly wrap reel and stats.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={wrapPublic}
                  onClick={() => setWrapPublic(!wrapPublic)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                    wrapPublic ? "bg-[#e11d48]" : "bg-[var(--mv-border)]"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${
                      wrapPublic ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>

            {saveError && (
              <p role="alert" className="text-[11px] font-medium text-rose-500">
                {saveError}
              </p>
            )}
              </div>
            </div>

            {/* Pinned Non-Scrolling Bottom Action Bar */}
            <div className="shrink-0 space-y-2.5 px-5 py-3 border-t border-black/[0.08] dark:border-white/10 bg-[var(--mv-card)]">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px]">
                {onLogout ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>Sign out</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1 font-medium text-[var(--mv-muted)] hover:text-[var(--mv-text)] transition-colors cursor-pointer"
                >
                  <FolderInput className="h-3 w-3" />
                  <span>Import library</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText("");
                    setDeleteStep(1);
                  }}
                  className="font-medium text-[var(--mv-muted)] hover:text-rose-500 transition-colors cursor-pointer"
                >
                  Delete account
                </button>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--mv-border)]/50">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3.5 text-xs font-medium rounded-xl border border-[var(--mv-border)] text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 h-8 px-4 text-xs font-semibold rounded-xl bg-[#e11d48] hover:bg-[#be123c] text-white shadow-sm active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isSaving ? "Saving..." : "Save"}</span>
                </button>
              </div>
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
                <div className="flex items-center justify-between pb-1">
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

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(0)}
                    className="h-8 px-3 text-xs font-medium rounded-xl border border-[var(--mv-border)] text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-colors cursor-pointer"
                  >
                    Keep Account
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="h-8 px-3 text-xs font-medium rounded-xl border border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-text)] hover:border-[var(--mv-muted)] transition-colors cursor-pointer"
                  >
                    Proceed to Deletion
                  </button>
                </div>
              </>
            )}

            {deleteStep === 2 && (
              <>
                <div className="flex items-center justify-between pb-1">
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

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    disabled={isDeleting}
                    className="h-8 px-3 text-xs font-medium rounded-xl border border-[var(--mv-border)] text-[var(--mv-text)] hover:bg-[var(--mv-bg)] transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!isConfirmValid || isDeleting}
                    onClick={handleExecuteDelete}
                    className="h-8 px-3.5 text-xs font-medium rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
