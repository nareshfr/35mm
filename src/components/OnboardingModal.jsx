import { useState, useEffect, useRef } from "react";
import { Check, AlertCircle, ArrowLeft, ArrowRight } from "lucide-react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { checkHandleRemoteAvailable, completeOnboarding } from "../services/authService";
import { sanitizeImageUrl } from "../utils/sanitizeUrl";
import {
  DEFAULT_AVATAR_PRESETS,
  resolveDefaultAvatarUrl,
} from "../utils/defaultAvatars";

const GENDER_OPTIONS = [
  "Prefer not to say",
  "Male",
  "Female",
  "Non-binary",
];

function cleanHandleInput(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 24);
}

export default function OnboardingModal({ profile, onComplete, onLogout }) {
  const initialName = String(profile?.display_name || "").trim();
  const rawInitialHandle = cleanHandleInput(profile?.handle || "");
  const initialHandle =
    rawInitialHandle && !rawInitialHandle.startsWith("user_") ? rawInitialHandle : "";
  const googleAvatarUrl = sanitizeImageUrl(profile?.avatar_url || "");
  const hasGoogleAvatar = Boolean(googleAvatarUrl);

  const [displayName, setDisplayName] = useState(initialName);
  const [handle, setHandle] = useState(initialHandle);
  const [age, setAge] = useState(profile?.age ? String(profile.age) : "");
  const [gender, setGender] = useState(profile?.gender || "Prefer not to say");
  const [selectedAvatar, setSelectedAvatar] = useState(() =>
    hasGoogleAvatar ? "google" : DEFAULT_AVATAR_PRESETS[0].id
  );
  const [googleAvatarFailed, setGoogleAvatarFailed] = useState(false);

  const [nameError, setNameError] = useState("");
  const [handleError, setHandleError] = useState("");
  const [handleStatus, setHandleStatus] = useState(
    initialHandle.length >= 3 ? "checking" : "idle"
  );
  const [ageError, setAgeError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBackingOut, setIsBackingOut] = useState(false);

  const checkSeqRef = useRef(0);

  const handleBackToLogin = async () => {
    if (isBackingOut) return;
    setIsBackingOut(true);
    try {
      if (isSupabaseConfigured && supabase?.auth?.signOut) {
        await supabase.auth.signOut().catch(() => {});
      }
      if (typeof window !== "undefined") {
        try {
          sessionStorage.removeItem("35mm-auth");
        } catch {
          // ignore storage errors
        }
      }
      await onLogout?.("/login");
    } finally {
      setIsBackingOut(false);
    }
  };

  const handleUsernameChange = (rawVal) => {
    const clean = cleanHandleInput(rawVal);
    setHandle(clean);
    if (!clean) {
      setHandleStatus("idle");
      setHandleError("");
      return;
    }
    if (clean.length < 3) {
      setHandleStatus("invalid");
      setHandleError("Username must be at least 3 characters.");
      return;
    }
    if (!/^[a-z0-9_]+$/.test(clean)) {
      setHandleStatus("invalid");
      setHandleError("Use lowercase letters, numbers, and underscores only.");
      return;
    }
    setHandleStatus("checking");
    setHandleError("");
  };

  // Debounced async uniqueness check for @handle against public.profiles
  useEffect(() => {
    const clean = cleanHandleInput(handle);
    if (!clean || clean.length < 3 || !/^[a-z0-9_]+$/.test(clean)) {
      return undefined;
    }

    const seq = ++checkSeqRef.current;
    const timer = setTimeout(async () => {
      const res = await checkHandleRemoteAvailable(clean, profile?.id || null);
      if (checkSeqRef.current !== seq) return;
      if (res.valid) {
        setHandleStatus("available");
        setHandleError("");
      } else {
        setHandleStatus("taken");
        setHandleError(res.error || `@${clean} is already taken`);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [handle, profile?.id]);

  const validateAge = (rawAge) => {
    const trimmed = String(rawAge || "").trim();
    if (!trimmed) return { valid: false, error: "Age is required." };
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 13 || parsed > 120) {
      return { valid: false, error: "Enter a valid age between 13 and 120." };
    }
    return { valid: true, value: parsed, error: "" };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");

    const cleanName = displayName.trim();
    if (!cleanName) {
      setNameError("Name is required.");
      return;
    }
    setNameError("");

    const cleanH = cleanHandleInput(handle);
    if (cleanH.length < 3) {
      setHandleError("Username must be at least 3 characters.");
      setHandleStatus("invalid");
      return;
    }

    const ageCheck = validateAge(age);
    if (!ageCheck.valid) {
      setAgeError(ageCheck.error);
      return;
    }
    setAgeError("");

    const resolvedAvatarUrl =
      selectedAvatar === "google" && hasGoogleAvatar
        ? googleAvatarUrl
        : resolveDefaultAvatarUrl(selectedAvatar);

    setIsSubmitting(true);
    try {
      const remoteCheck = await checkHandleRemoteAvailable(cleanH, profile?.id || null);
      if (!remoteCheck.valid) {
        setHandleStatus("taken");
        setHandleError(remoteCheck.error || `@${cleanH} is already taken`);
        setIsSubmitting(false);
        return;
      }

      const updatedProfile = await completeOnboarding({
        display_name: cleanName,
        handle: cleanH,
        age: ageCheck.value,
        gender,
        avatar_url: resolvedAvatarUrl,
      });

      onComplete?.(updatedProfile);
    } catch (err) {
      const msg = err?.message || "Could not complete setup. Please try again.";
      if (msg.toLowerCase().includes("taken") || msg.toLowerCase().includes("handle")) {
        setHandleError(msg);
        setHandleStatus("taken");
      } else {
        setSubmitError(msg);
      }
      setIsSubmitting(false);
    }
  };

  const canSubmit =
    !isSubmitting &&
    Boolean(displayName.trim()) &&
    cleanHandleInput(handle).length >= 3 &&
    handleStatus !== "taken" &&
    handleStatus !== "invalid" &&
    handleStatus !== "checking" &&
    validateAge(age).valid;

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-[var(--mv-bg)] px-4 py-8 text-[var(--mv-text)] transition-colors duration-200">
      <div className="mv-background-glow" aria-hidden="true" />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-[var(--mv-border)] bg-[var(--mv-card)] p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={handleBackToLogin}
            disabled={isSubmitting || isBackingOut}
            aria-label="Back to login"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--mv-muted)] transition-colors hover:bg-[var(--mv-border)]/40 hover:text-[var(--mv-text)] disabled:opacity-50 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <span
            style={{
              fontFamily:
                '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif',
              fontWeight: 900,
              fontStyle: "italic",
              letterSpacing: "0.02em",
            }}
            className="text-xl text-[var(--mv-text)]"
          >
            35mm
          </span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-[var(--mv-text)]">
          Finish setting up your archive
        </h1>
        <p className="mt-1.5 text-sm text-[var(--mv-muted)]">
          Choose a portrait, handle, and private profile details before entering.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {/* Default Avatar Picker */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-[var(--mv-text)]">
              Profile portrait
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {hasGoogleAvatar && !googleAvatarFailed && (
                <button
                  type="button"
                  onClick={() => setSelectedAvatar("google")}
                  title="Google Account Photo"
                  aria-label="Use Google Account Photo"
                  className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-full transition-all duration-150 cursor-pointer ${
                    selectedAvatar === "google"
                      ? "ring-2 ring-[#e11d48] ring-offset-2 ring-offset-[var(--mv-card)] scale-105"
                      : "opacity-80 hover:opacity-100 ring-1 ring-[var(--mv-border)]"
                  }`}
                >
                  <img
                    src={googleAvatarUrl}
                    alt="Google avatar"
                    className="h-full w-full object-cover"
                    onError={() => {
                      setGoogleAvatarFailed(true);
                      if (selectedAvatar === "google") {
                        setSelectedAvatar(DEFAULT_AVATAR_PRESETS[0].id);
                      }
                    }}
                  />
                </button>
              )}

              {DEFAULT_AVATAR_PRESETS.map((preset) => {
                const isSelected = selectedAvatar === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedAvatar(preset.id)}
                    title={preset.label}
                    aria-label={preset.label}
                    aria-pressed={isSelected}
                    className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-full transition-all duration-150 cursor-pointer ${
                      isSelected
                        ? "ring-2 ring-[#e11d48] ring-offset-2 ring-offset-[var(--mv-card)] scale-105"
                        : "opacity-85 hover:opacity-100 ring-1 ring-[var(--mv-border)]"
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

          {/* 1. Name */}
          <div>
            <label
              htmlFor="onboarding-name"
              className="mb-1.5 block text-xs font-semibold text-[var(--mv-text)]"
            >
              Name
            </label>
            <input
              id="onboarding-name"
              type="text"
              required
              autoFocus
              maxLength={60}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (nameError) setNameError("");
              }}
              placeholder="Your name"
              className={`w-full rounded-xl border bg-[var(--mv-bg)] px-3.5 py-2.5 text-sm text-[var(--mv-text)] placeholder-[var(--mv-muted)] outline-none transition-colors focus:ring-1 ${
                nameError
                  ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/30"
                  : "border-[var(--mv-border)] focus:border-[#e11d48] focus:ring-[#e11d48]/30"
              }`}
            />
            {nameError && (
              <p className="mt-1 text-[11px] font-medium text-rose-500">{nameError}</p>
            )}
          </div>

          {/* 2. Username (@handle) */}
          <div>
            <label
              htmlFor="onboarding-handle"
              className="mb-1.5 block text-xs font-semibold text-[var(--mv-text)]"
            >
              Username
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--mv-muted)]">
                @
              </span>
              <input
                id="onboarding-handle"
                type="text"
                required
                maxLength={24}
                value={handle}
                onChange={(e) => handleUsernameChange(e.target.value)}
                placeholder="your_handle"
                className={`w-full rounded-xl border bg-[var(--mv-bg)] py-2.5 pl-8 pr-10 text-sm text-[var(--mv-text)] placeholder-[var(--mv-muted)] outline-none transition-colors focus:ring-1 ${
                  handleError
                    ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/30"
                    : handleStatus === "available"
                    ? "border-emerald-500/60 focus:border-emerald-500 focus:ring-emerald-500/25"
                    : "border-[var(--mv-border)] focus:border-[#e11d48] focus:ring-[#e11d48]/30"
                }`}
              />
              <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                {handleStatus === "checking" && (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--mv-muted)]/30 border-t-[var(--mv-text)]" />
                )}
                {handleStatus === "available" && !handleError && (
                  <Check className="h-4 w-4 text-emerald-500" />
                )}
                {(handleStatus === "taken" || handleError) && (
                  <AlertCircle className="h-4 w-4 text-rose-500" />
                )}
              </div>
            </div>
            {handleError ? (
              <p className="mt-1 text-[11px] font-medium text-rose-500">{handleError}</p>
            ) : (
              <p className="mt-1 text-[11px] text-[var(--mv-muted)]">
                Lowercase letters, numbers, and underscores.
              </p>
            )}
          </div>

          {/* 3. Age */}
          <div>
            <label
              htmlFor="onboarding-age"
              className="mb-1.5 block text-xs font-semibold text-[var(--mv-text)]"
            >
              Age
            </label>
            <input
              id="onboarding-age"
              type="number"
              inputMode="numeric"
              min={13}
              max={120}
              required
              value={age}
              onChange={(e) => {
                setAge(e.target.value);
                if (ageError) setAgeError("");
              }}
              placeholder=""
              className={`w-full rounded-xl border bg-[var(--mv-bg)] px-3.5 py-2.5 text-sm text-[var(--mv-text)] placeholder-[var(--mv-muted)] outline-none transition-colors tabular-nums focus:ring-1 ${
                ageError
                  ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/30"
                  : "border-[var(--mv-border)] focus:border-[#e11d48] focus:ring-[#e11d48]/30"
              }`}
            />
            {ageError ? (
              <p className="mt-1 text-[11px] font-medium text-rose-500">{ageError}</p>
            ) : (
              <p className="mt-1 text-[11px] text-[var(--mv-muted)]">
                13–120. Kept private and never displayed publicly.
              </p>
            )}
          </div>

          {/* 4. Private Gender Pills */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[var(--mv-text)]">
              Gender <span className="font-normal text-[var(--mv-muted)]">(optional, private)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {GENDER_OPTIONS.map((opt) => {
                const isSelected = gender === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setGender(opt)}
                    aria-pressed={isSelected}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
                      isSelected
                        ? "border-[#e11d48] bg-[#e11d48]/12 font-semibold text-[#e11d48]"
                        : "border-[var(--mv-border)] bg-[var(--mv-bg)] text-[var(--mv-muted)] hover:border-[var(--mv-text)]/30 hover:text-[var(--mv-text)]"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {submitError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-500">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#e11d48]/20 transition-all hover:bg-[#be123c] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {isSubmitting ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <>
                <span>Enter 35mm</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
