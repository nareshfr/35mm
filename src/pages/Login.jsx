import { useState, useId, useEffect, useMemo, useCallback } from "react";
import { Eye, EyeOff, ArrowRight, Check, AlertCircle, Sparkles, X } from "lucide-react";
import InfiniteMenu from "../components/InfiniteMenu";
import "../components/InfiniteMenu.css";
import { getPopularMovies } from "../lib/trakt";
import {
  login,
  signup,
  loginWithGoogle,
  continueAsGuest,
  checkHandleAvailable,
  checkHandleRemoteAvailable,
  checkEmailAvailable,
  resetPassword,
} from "../services/authService";

const TOP_RATED_ITEMS = [
  {
    image: "https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg",
    title: "Dune: Part Two",
    meta: "2024 · Sci-Fi / Adventure · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    title: "Interstellar",
    meta: "2014 · Sci-Fi / Drama · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/fqldf2t8ztc9aiwn397ml3bd415.jpg",
    title: "Arcane",
    meta: "2021 · Animation / Fantasy · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg",
    title: "Blade Runner 2049",
    meta: "2017 · Sci-Fi / Neo-Noir · ★ 4.8",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
    title: "Oppenheimer",
    meta: "2023 · Historical Drama · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/jtljtN4L6WcvyN0q4K8w9U1iG6m.jpg",
    title: "Severance",
    meta: "2022 · Psychological Thriller · ★ 4.8",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/nOpary3p4f9cazyj1bCGkBNoaIS.jpg",
    title: "Dark",
    meta: "2017 · Mystery / Sci-Fi · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg",
    title: "Spider-Man: Across the Spider-Verse",
    meta: "2023 · Animation / Action · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg",
    title: "Spirited Away",
    meta: "2001 · Animation / Fantasy · ★ 4.8",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    title: "The Dark Knight",
    meta: "2008 · Action / Crime · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/7jSWnnszT7Ur5BiWkyA19IiKjkm.jpg",
    title: "Cyberpunk: Edgerunners",
    meta: "2022 · Cyberpunk / Action · ★ 4.8",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/uKvVjHNqB5VmOrdxqMisytaq9m.jpg",
    title: "The Last of Us",
    meta: "2023 · Post-Apocalyptic · ★ 4.8",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/7udZXJg8z4AOP9z64nN2Q7UjJ9D.jpg",
    title: "Succession",
    meta: "2018 · Drama · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/7O4iVfOMQmdCSxhOg1WNzG1AgYT.jpg",
    title: "Shōgun",
    meta: "2024 · Historical Drama · ★ 4.8",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
    title: "Parasite",
    meta: "2019 · Thriller / Drama · ★ 4.9",
  },
  {
    image: "https://image.tmdb.org/t/p/w500/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg",
    title: "Arrival",
    meta: "2016 · Sci-Fi / Mystery · ★ 4.8",
  },
];

export default function Login({ onLogin, onSkip }) {
  const [mode, setMode] = useState("signup"); // 'signup' | 'login'
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [remoteItems, setRemoteItems] = useState(null);
  const [activeItem, setActiveItem] = useState(TOP_RATED_ITEMS[0]);

  useEffect(() => {
    let active = true;
    getPopularMovies(20).then((movies) => {
      if (active && Array.isArray(movies) && movies.length > 0) {
        setRemoteItems(
          movies.map((m) => ({
            image: m.poster,
            title: m.title,
            meta: `${m.year || 2024} · ${m.genres?.[0] || "Cinema"} · ★ ${m.rating || "4.8"}`,
          }))
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const menuItems = useMemo(() => remoteItems || TOP_RATED_ITEMS, [remoteItems]);

  const handleActiveChange = useCallback((item) => {
    if (item) setActiveItem(item);
  }, []);

  // Sign Up form state
  const [signupHandle, setSignupHandle] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [handleError, setHandleError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [handleAvailable, setHandleAvailable] = useState(false);

  // Log In form state
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginGeneralError, setLoginGeneralError] = useState("");
  const [authNotice, setAuthNotice] = useState("");

  // Modal states: Password Reset & Google Username step
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSubmitted, setForgotSubmitted] = useState(false);

  const [showGoogleHandleModal, setShowGoogleHandleModal] = useState(false);
  const [googleChosenHandle, setGoogleChosenHandle] = useState("");
  const [googleHandleError, setGoogleHandleError] = useState("");

  const forgotEmailId = useId();
  const googleHandleId = useId();

  // Password strength calculation
  const getPasswordStrength = (pass) => {
    if (!pass) return { score: 0, label: "", color: "" };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (pass.length >= 12) score += 1;
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
    if (/[0-9]/.test(pass) || /[^A-Za-z0-9]/.test(pass)) score += 1;

    if (pass.length < 8) return { score: 1, label: "Too short (min 8 chars)", color: "text-rose-400" };
    if (score <= 2) return { score: 2, label: "Fair", color: "text-amber-400" };
    if (score === 3) return { score: 3, label: "Good", color: "text-sky-400" };
    return { score: 4, label: "Strong", color: "text-emerald-400" };
  };

  const passwordStrength = getPasswordStrength(signupPassword);

  // Real-time handle validation
  const handleHandleChange = (val) => {
    const cleaned = val.toLowerCase().replace(/[^a-z0-9_]/g, "");
    setSignupHandle(cleaned);
    setHandleAvailable(false);

    if (!cleaned) {
      setHandleError("");
      return;
    }

    const res = checkHandleAvailable(cleaned);
    if (!res.valid) {
      setHandleError(res.error);
    } else {
      setHandleError("");
      setHandleAvailable(true);
    }
  };

  // Email format & duplicate check
  const handleEmailBlur = () => {
    if (!signupEmail) return;
    const res = checkEmailAvailable(signupEmail);
    if (!res.valid) {
      setEmailError(res.error);
    } else {
      setEmailError("");
    }
  };

  // 1. Submit Sign Up
  const handleSignUpSubmit = async (e) => {
    e.preventDefault();
    if (handleError || emailError || signupPassword.length < 8) return;

    if (!signupHandle || signupHandle.length < 3) {
      setHandleError("Choose a handle with at least 3 characters");
      return;
    }

    setIsSubmitting(true);
    setAuthNotice("");
    try {
      const remoteCheck = await checkHandleRemoteAvailable(signupHandle);
      if (!remoteCheck.valid) {
        setIsSubmitting(false);
        setHandleError(remoteCheck.error);
        return;
      }

      const session = await signup({
        username: signupHandle,
        email: signupEmail,
        password: signupPassword,
      });
      setIsSubmitting(false);
      if (session?.pendingConfirmation) {
        setAuthNotice(`Confirmation link sent to ${session.email}. Verify your email, then log in.`);
        setLoginIdentifier(session.email);
        setMode("login");
        return;
      }
      onLogin?.(session.user);
    } catch (err) {
      setIsSubmitting(false);
      const msg = err.message || "Failed to create account";
      if (msg.toLowerCase().includes("handle") || msg.toLowerCase().includes("taken")) {
        setHandleError(msg);
      } else {
        setEmailError(msg);
      }
    }
  };

  // 2. Submit Log In
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginGeneralError("");

    if (!loginIdentifier.trim() || !loginPassword) {
      setLoginGeneralError("Incorrect email/username or password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await login({
        identifier: loginIdentifier,
        password: loginPassword,
      });
      setIsSubmitting(false);
      onLogin?.(session.user);
    } catch {
      setIsSubmitting(false);
      setLoginGeneralError("Incorrect email/username or password.");
    }
  };

  // 3. Google OAuth Flow
  const handleGoogleOAuth = async () => {
    setIsSubmitting(true);
    setLoginGeneralError("");
    if (mode === "signup") {
      setIsSubmitting(false);
      setShowGoogleHandleModal(true);
    } else {
      try {
        const session = await loginWithGoogle();
        if (session?.redirecting) return;
        setIsSubmitting(false);
        onLogin?.(session.user);
      } catch (err) {
        setIsSubmitting(false);
        setLoginGeneralError(err.message || "Google sign-in failed.");
      }
    }
  };

  const handleFinishGoogleSignUp = async (e) => {
    e.preventDefault();
    const cleaned = googleChosenHandle.toLowerCase().replace(/[^a-z0-9_]/g, "");
    const res = await checkHandleRemoteAvailable(cleaned);
    if (!res.valid) {
      setGoogleHandleError(res.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await loginWithGoogle(cleaned);
      if (session?.redirecting) return;
      setIsSubmitting(false);
      setShowGoogleHandleModal(false);
      onLogin?.(session.user);
    } catch (err) {
      setIsSubmitting(false);
      setGoogleHandleError(err.message || "Error creating account");
    }
  };

  const handleGuest = async () => {
    const session = await continueAsGuest();
    if (onSkip) {
      onSkip();
    } else if (onLogin) {
      onLogin(session.user);
    }
  };

  return (
    <div
      style={{
        fontFamily:
          '"Helvetica Neue", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
      className="relative isolate flex min-h-screen w-full flex-col overflow-hidden bg-[#09090b] text-white lg:flex-row font-sans"
    >
      {/* LEFT COLUMN: Interactive WebGL Poster Sphere (60% width on desktop, hidden on mobile) */}
      <div className="hidden lg:block lg:relative lg:flex lg:w-[60%] xl:w-[62%] h-screen min-h-screen overflow-hidden bg-[#0d0d10] select-none">
        {/* 3D InfiniteMenu Sphere (Fill exact column) */}
        <div className="absolute inset-0 w-full h-full z-0">
          <InfiniteMenu
            items={menuItems}
            count={120}
            tileSize={0.62}
            roundness={0.14}
            zoom={1.25}
            pullBack={0.9}
            stretch={0.5}
            inertia={0.6}
            autoplay={4}
            grayscale={false}
            dim={0.25}
            intro={true}
            showInfo={false}
            theme="dark"
            accentColor="#E58498"
            onActiveChange={handleActiveChange}
            className="w-full h-full"
            style={{ width: "100%", height: "100%" }}
          />
        </div>

        {/* Top-Left: Clean 35mm Wordmark + Top Rated Archive Eyebrow */}
        <div className="pointer-events-none absolute left-8 top-8 xl:left-10 xl:top-10 z-20 flex items-center gap-2.5">
          <span
            style={{
              fontFamily:
                '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif',
              fontWeight: 900,
              fontStyle: "italic",
              letterSpacing: "0.02em",
            }}
            className="text-xl xl:text-2xl text-white"
          >
            35mm
          </span>
          <span className="h-3 w-px bg-white/20" />
          <span className="text-[10px] font-bold tracking-[0.2em] text-[#E58498] uppercase">
            TOP RATED ARCHIVE
          </span>
        </div>

        {/* Top subtle vignette gradient */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#09090b]/80 to-transparent z-10" />

        {/* Bottom smooth dark gradient scrim (pointer-events-none so full canvas is draggable) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#09090b] via-[#09090b]/70 to-transparent z-10" />

        {/* Anchored Compact Editorial Caption (Bottom-Left) */}
        <div className="pointer-events-none absolute bottom-8 left-8 xl:bottom-10 xl:left-10 z-20 max-w-md">
          <h2 className="text-2xl xl:text-3xl font-bold tracking-tight text-white leading-tight">
            {activeItem?.title || "Dune: Part Two"}
          </h2>
          <p className="mt-1 text-xs xl:text-sm font-medium text-white/70 tracking-wide">
            {activeItem?.meta || "2024 · Sci-Fi / Adventure · ★ 4.9"}
          </p>
        </div>

        {/* Legible drag micro-hint at Bottom-Right Corner */}
        <div className="pointer-events-none absolute bottom-8 right-8 xl:bottom-10 xl:right-10 z-20 text-[11px] font-medium tracking-wide text-white/45">
          Drag to spin archive
        </div>
      </div>

      {/* RIGHT COLUMN: Auth Panel (40% width on desktop, centered cleanly on mobile) */}
      <div className="relative z-10 flex w-full lg:w-[40%] xl:w-[38%] min-h-screen flex-col justify-center items-center px-4 py-8 sm:px-8 sm:py-12 lg:p-12 xl:p-16 bg-[#09090b] border-t-0 lg:border-l border-white/5">
        <div className="w-full max-w-sm sm:max-w-md mx-auto space-y-6">
          {/* Header */}
          <div>
            {/* Mobile-only wordmark */}
            <div className="mb-6 flex items-center gap-2.5 lg:hidden">
              <span
                style={{
                  fontFamily:
                    '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif',
                  fontWeight: 900,
                  fontStyle: "italic",
                  letterSpacing: "0.02em",
                }}
                className="text-xl text-white"
              >
                35mm
              </span>
              <span className="h-3 w-px bg-white/20" />
              <span className="text-[10px] font-bold tracking-[0.2em] text-[#E58498] uppercase">
                TOP RATED ARCHIVE
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {mode === "signup" ? "Create your account" : "Welcome back"}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#a1a1aa]">
              Track films, shows, books, and manga in one place.
            </p>
          </div>

          {/* Continue with Google Button */}
          <div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleGoogleOAuth}
              className="flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-[#16161a] text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#1f1f25] hover:border-white/25 active:scale-[0.99] disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>

          {/* Subtle "or" Divider */}
          <div className="flex items-center gap-3 my-4">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
              or
            </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {/* Login General Error Banner */}
          {loginGeneralError && mode === "login" && (
            <div className="flex items-center gap-2 rounded-xl bg-rose-950/40 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{loginGeneralError}</span>
            </div>
          )}

          {/* Email confirmation notice */}
          {authNotice && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-950/40 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{authNotice}</span>
            </div>
          )}

          {/* 1. SIGN UP FORM */}
          {mode === "signup" && (
            <form onSubmit={handleSignUpSubmit} className="space-y-4">
              {/* @handle */}
              <div>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#a1a1aa]">
                    @
                  </span>
                  <input
                    type="text"
                    required
                    value={signupHandle}
                    onChange={(e) => handleHandleChange(e.target.value)}
                    placeholder="handle (e.g. nrs_35)"
                    className={`w-full rounded-xl border bg-[#131317] py-3 pl-8 pr-10 text-sm text-white placeholder-[#a1a1aa] outline-none transition-all focus:ring-1 focus:ring-[#E58498]/40 ${
                      handleError
                        ? "border-rose-500/60 focus:border-rose-500"
                        : handleAvailable
                        ? "border-emerald-500/60 focus:border-emerald-500"
                        : "border-white/12 focus:border-[#E58498]"
                    }`}
                  />
                  {handleAvailable && !handleError && (
                    <Check className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-400" />
                  )}
                </div>
                {handleError && (
                  <p className="mt-1 px-1 text-[11px] font-medium text-rose-400">
                    {handleError}
                  </p>
                )}
              </div>

              {/* Email Address */}
              <div>
                <input
                  type="email"
                  required
                  value={signupEmail}
                  onChange={(e) => {
                    setSignupEmail(e.target.value);
                    if (emailError) setEmailError("");
                  }}
                  onBlur={handleEmailBlur}
                  placeholder="Email address"
                  className={`w-full rounded-xl border bg-[#131317] px-4 py-3 text-sm text-white placeholder-[#a1a1aa] outline-none transition-all focus:ring-1 focus:ring-[#E58498]/40 ${
                    emailError
                      ? "border-rose-500/60 focus:border-rose-500"
                      : "border-white/12 focus:border-[#E58498]"
                  }`}
                />
                {emailError && (
                  <div className="mt-1 flex items-center justify-between px-1 text-[11px]">
                    <span className="font-medium text-rose-400">{emailError}</span>
                    {emailError.includes("already exists") && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoginIdentifier(signupEmail);
                          setMode("login");
                        }}
                        className="font-bold text-[#E58498] underline ml-1"
                      >
                        Log in
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Password */}
              <div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="Password (min 8 chars)"
                    className="w-full rounded-xl border border-white/12 bg-[#131317] px-4 py-3 pr-11 text-sm text-white placeholder-[#a1a1aa] outline-none transition-all focus:border-[#E58498] focus:ring-1 focus:ring-[#E58498]/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#a1a1aa] transition-colors hover:text-white"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {/* Inline Password Strength Bar */}
                {signupPassword.length > 0 && (
                  <div className="mt-2 space-y-1 px-1">
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((level) => (
                        <div
                          key={level}
                          className={`h-1 rounded-full transition-colors ${
                            passwordStrength.score >= level
                              ? passwordStrength.score === 1
                                ? "bg-rose-400"
                                : passwordStrength.score === 2
                                ? "bg-amber-400"
                                : passwordStrength.score === 3
                                ? "bg-sky-400"
                                : "bg-emerald-400"
                              : "bg-white/10"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex justify-between text-[10px]">
                      <span className={passwordStrength.color}>{passwordStrength.label}</span>
                      <span className="text-[#a1a1aa]">Minimum 8 characters</span>
                    </div>
                  </div>
                )}
              </div>

              {/* High-Contrast Primary CTA Button */}
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  Boolean(handleError) ||
                  Boolean(emailError) ||
                  signupPassword.length < 8
                }
                className="group mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8E264C] to-[#6E1E3B] px-4 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#6E1E3B]/25 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
              >
                <span>{isSubmitting ? "Creating account..." : "Sign up"}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>

              {/* Terms line */}
              <p className="pt-1 text-center text-[11px] leading-relaxed text-[#a1a1aa]">
                By continuing, you agree to 35mm{" "}
                <span className="cursor-pointer underline hover:text-white">
                  Terms of Service
                </span>{" "}
                and{" "}
                <span className="cursor-pointer underline hover:text-white">
                  Privacy Policy
                </span>
                .
              </p>
            </form>
          )}

          {/* 2. LOG IN FORM */}
          {mode === "login" && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {/* Single Combined Identifier */}
              <div>
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="Email or @handle"
                  className="w-full rounded-xl border border-white/12 bg-[#131317] px-4 py-3 text-sm text-white placeholder-[#a1a1aa] outline-none transition-all focus:border-[#E58498] focus:ring-1 focus:ring-[#E58498]/40"
                />
              </div>

              {/* Password */}
              <div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full rounded-xl border border-white/12 bg-[#131317] px-4 py-3 pr-11 text-sm text-white placeholder-[#a1a1aa] outline-none transition-all focus:border-[#E58498] focus:ring-1 focus:ring-[#E58498]/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#a1a1aa] transition-colors hover:text-white"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotSubmitted(false);
                      setShowForgotModal(true);
                    }}
                    className="text-[11px] font-medium text-[#a1a1aa] underline decoration-white/20 underline-offset-4 hover:text-white"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>

              {/* High-Contrast Primary CTA Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="group mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8E264C] to-[#6E1E3B] px-4 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#6E1E3B]/25 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
              >
                <span>{isSubmitting ? "Signing in..." : "Log in"}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>

              {/* Terms line */}
              <p className="pt-1 text-center text-[11px] leading-relaxed text-[#a1a1aa]">
                By continuing, you agree to 35mm{" "}
                <span className="cursor-pointer underline hover:text-white">
                  Terms of Service
                </span>{" "}
                and{" "}
                <span className="cursor-pointer underline hover:text-white">
                  Privacy Policy
                </span>
                .
              </p>
            </form>
          )}

          {/* Switch mode links cleanly placed below Terms line */}
          <div className="border-t border-white/10 pt-4 text-center">
            {mode === "signup" ? (
              <p className="text-xs text-[#a1a1aa]">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setLoginGeneralError("");
                    setMode("login");
                  }}
                  className="font-semibold text-white underline decoration-white/30 underline-offset-4 hover:text-[#E58498] ml-1"
                >
                  Log in
                </button>
              </p>
            ) : (
              <p className="text-xs text-[#a1a1aa]">
                New to 35mm?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                  }}
                  className="font-semibold text-white underline decoration-white/30 underline-offset-4 hover:text-[#E58498] ml-1"
                >
                  Sign up
                </button>
              </p>
            )}
          </div>

          {/* Clean, understated Continue as Guest text link */}
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={handleGuest}
              className="text-xs font-medium text-[#a1a1aa] hover:text-white transition-colors"
            >
              Continue as Guest →
            </button>
          </div>
        </div>
      </div>

      {/* MODAL 1: Password Recovery Flow */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d0d10] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              className="absolute right-4 top-4 text-white/50 hover:text-white"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>

            {!forgotSubmitted ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await resetPassword(forgotEmail);
                  } catch {
                    // Preserve generic recovery confirmation for email privacy
                  }
                  setForgotSubmitted(true);
                }}
                className="space-y-4"
              >
                <div>
                  <h3 className="text-lg font-bold text-white">Reset Password</h3>
                  <p className="mt-1 text-xs text-[#a1a1aa]">
                    Enter your email to receive recovery instructions.
                  </p>
                </div>

                <div>
                  <label htmlFor={forgotEmailId} className="sr-only">
                    Account email
                  </label>
                  <input
                    id={forgotEmailId}
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="name@domain.com"
                    className="w-full rounded-xl border border-white/12 bg-[#131317] px-4 py-3 text-sm text-white placeholder-[#a1a1aa] outline-none focus:border-[#E58498]"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-gradient-to-r from-[#8E264C] to-[#6E1E3B] py-3 text-xs font-semibold text-white hover:brightness-110 shadow-xs"
                >
                  Send Recovery Link
                </button>
              </form>
            ) : (
              <div className="space-y-4 py-2 text-center">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-500/10 text-emerald-400">
                  <Check className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Recovery Link Sent</h3>
                  <p className="mt-1 text-xs text-[#a1a1aa]">
                    If an account exists for <span className="text-white">{forgotEmail}</span>, a link has been dispatched.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="w-full rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  Return to Log in
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: Google OAuth First-Time Handle Prompt */}
      {showGoogleHandleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d0d10] p-6 shadow-2xl">
            <form onSubmit={handleFinishGoogleSignUp} className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E58498]">
                <Sparkles className="h-4 w-4" />
                <span>One Last Step</span>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Choose your username</h3>
                <p className="mt-1 text-xs text-[#a1a1aa]">
                  Pick a unique handle to identify your 35mm diary and taste fusion.
                </p>
              </div>

              <div>
                <label htmlFor={googleHandleId} className="sr-only">
                  Choose username
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#a1a1aa]">
                    @
                  </span>
                  <input
                    id={googleHandleId}
                    type="text"
                    required
                    autoFocus
                    value={googleChosenHandle}
                    onChange={(e) => {
                      setGoogleChosenHandle(e.target.value);
                      setGoogleHandleError("");
                    }}
                    placeholder="yourhandle"
                    className="w-full rounded-xl border border-white/12 bg-[#131317] py-3 pl-8 pr-4 text-sm text-white placeholder-[#a1a1aa] outline-none focus:border-[#E58498]"
                  />
                </div>
                {googleHandleError && (
                  <p className="mt-1 text-[11px] font-medium text-rose-400">{googleHandleError}</p>
                )}
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-[#8E264C] to-[#6E1E3B] py-3 text-xs font-semibold text-white hover:brightness-110 shadow-xs"
              >
                Complete & Enter 35mm →
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
