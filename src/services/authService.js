/**
 * Auth Service for 35mm
 * Manages real Supabase Email/Password & Google OAuth authentication,
 * session persistence via onAuthStateChange, and local Guest demo mode.
 */

import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { apiFetch, isBackendConfigured } from "./apiConfig";

/** @migration → httpOnly JWT cookie (server-issued, never client-readable) */
const AUTH_STORAGE_KEY = "35mm_auth_session";
const AUTH_EVENT = "35mm:auth-changed";
const PENDING_GOOGLE_HANDLE_KEY = "35mm_pending_google_handle";
const PENDING_HANDLE_KEY = "35mm_pending_handle";
const PENDING_OAUTH_ROUTE_KEY = "35mm_oauth_pending_route";

const EXISTING_HANDLES = new Set([
  "nrs",
  "admin",
  "35mm",
  "curator",
  "director",
  "elena_cine",
  "marcus_v",
  "sophia_reads",
]);

const EXISTING_EMAILS = new Set([
  "nrs@35mm.app",
  "demo@35mm.app",
  "user@example.com",
  "admin@35mm.app",
]);

function normalizeHandle(raw) {
  return (raw || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "");
}

function mapSupabaseSession(sbSession) {
  if (!sbSession?.user) return null;
  const u = sbSession.user;
  const meta = u.user_metadata || {};
  const emailName = u.email ? u.email.split("@")[0] : "explorer";
  const handle = normalizeHandle(meta.handle || meta.preferred_username || emailName) || "explorer";

  return {
    user: {
      id: u.id,
      username: handle,
      name: meta.full_name || meta.name || handle,
      email: u.email || "",
      avatar: meta.avatar_url || meta.picture || "",
      isGuest: false,
      provider: u.app_metadata?.provider || "email",
    },
    token: sbSession.access_token || "",
    loggedInAt: new Date().toISOString(),
  };
}

export function getSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isRealSupabaseUser() {
  const session = getSession();
  return Boolean(isSupabaseConfigured && session?.user?.id && !session.user.isGuest);
}

export function subscribeAuth(listener) {
  if (typeof window === "undefined" || typeof listener !== "function") return () => {};
  const handler = () => listener(getSession());
  window.addEventListener(AUTH_EVENT, handler);
  return () => window.removeEventListener(AUTH_EVENT, handler);
}

function setSession(session) {
  if (typeof window === "undefined") return;
  if (session) {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    sessionStorage.setItem("35mm-auth", "true");
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem("35mm-auth");
  }
  window.dispatchEvent(new CustomEvent(AUTH_EVENT));
}

/**
 * Ensures a row in public.profiles exists for a signed-in Supabase user
 * and applies any chosen handle from signup/Google OAuth flow.
 */
async function syncSupabaseProfileRow(sbUser, explicitHandle = null) {
  if (!isSupabaseConfigured || !sbUser?.id) return;

  const meta = sbUser.user_metadata || {};
  let pendingHandle = explicitHandle || null;

  if (!pendingHandle && typeof window !== "undefined") {
    try {
      pendingHandle =
        localStorage.getItem(PENDING_GOOGLE_HANDLE_KEY) ||
        localStorage.getItem(PENDING_HANDLE_KEY) ||
        null;
    } catch {
      pendingHandle = null;
    }
  }

  const fallbackHandle = normalizeHandle(
    pendingHandle || meta.handle || meta.preferred_username || (sbUser.email ? sbUser.email.split("@")[0] : "")
  );
  const safeHandle =
    fallbackHandle.length >= 3
      ? fallbackHandle
      : `user_${sbUser.id.replace(/-/g, "").slice(0, 8)}`;

  try {
    const { data: existing } = await supabase
      .from("profiles")
      .select("id, handle")
      .eq("id", sbUser.id)
      .maybeSingle();

    if (!existing) {
      const payload = {
        id: sbUser.id,
        handle: safeHandle,
        display_name: meta.full_name || meta.name || safeHandle,
        avatar_url: meta.avatar_url || meta.picture || null,
        email: sbUser.email || null,
      };
      let { error } = await supabase.from("profiles").insert(payload);
      // Fallback if DB profiles table doesn't have an email column
      if (error && (error.code === "42703" || String(error.message || "").includes("email"))) {
        const { email: _ignored, ...withoutEmail } = payload;
        ({ error } = await supabase.from("profiles").insert(withoutEmail));
      }
      // If handle collided on new OAuth/signup, retry with unique suffix
      if (error?.code === "23505") {
        const suffixHandle = `${safeHandle.slice(0, 18)}_${sbUser.id.slice(0, 4)}`;
        const { email: _ignored, ...withoutEmail } = payload;
        await supabase.from("profiles").insert({ ...withoutEmail, handle: suffixHandle });
      }
    } else if (pendingHandle && existing.handle !== safeHandle) {
      await supabase
        .from("profiles")
        .update({ handle: safeHandle })
        .eq("id", sbUser.id);
    }

    if (typeof window !== "undefined") {
      localStorage.removeItem(PENDING_GOOGLE_HANDLE_KEY);
      localStorage.removeItem(PENDING_HANDLE_KEY);
      window.dispatchEvent(new CustomEvent("35mm:social-updated"));
    }
  } catch (err) {
    console.warn("[authService] syncSupabaseProfileRow skipped:", err?.message || err);
  }
}

let authListenerInitialized = false;

function restorePendingOAuthRoute() {
  if (typeof window === "undefined") return;
  try {
    const savedRoute = sessionStorage.getItem(PENDING_OAUTH_ROUTE_KEY);
    if (!savedRoute) return;
    sessionStorage.removeItem(PENDING_OAUTH_ROUTE_KEY);
    if (savedRoute.startsWith("/")) {
      window.history.replaceState({}, "", savedRoute);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  } catch {
    // ignore storage/history errors
  }
}

/**
 * Initializes Supabase auth state listener on app boot so signed-in users stay logged in
 * across refreshes while preserving Guest demo sessions in sessionStorage.
 */
export function initAuthListener() {
  if (!isSupabaseConfigured || typeof window === "undefined") {
    return () => {};
  }

  let active = true;

  // Hydrate initial Supabase session on mount
  supabase.auth
    .getSession()
    .then(async ({ data }) => {
      if (!active) return;
      if (data?.session?.user) {
        const mapped = mapSupabaseSession(data.session);
        setSession(mapped);
        restorePendingOAuthRoute();
        await syncSupabaseProfileRow(data.session.user);
      } else {
        const current = getSession();
        if (current && !current.user?.isGuest) {
          setSession(null);
        }
      }
    })
    .catch(() => {});

  if (authListenerInitialized) {
    return () => {
      active = false;
    };
  }
  authListenerInitialized = true;

  const { data: subscription } = supabase.auth.onAuthStateChange(async (event, sbSession) => {
    if (!active) return;

    if (sbSession?.user) {
      const mapped = mapSupabaseSession(sbSession);
      setSession(mapped);
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        restorePendingOAuthRoute();
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "INITIAL_SESSION") {
        await syncSupabaseProfileRow(sbSession.user);
      }
    } else if (event === "SIGNED_OUT") {
      setSession(null);
      window.dispatchEvent(new CustomEvent("35mm:logout"));
    } else if (event === "INITIAL_SESSION") {
      const current = getSession();
      if (current && !current.user?.isGuest) {
        setSession(null);
      }
    }
  });

  return () => {
    active = false;
    subscription?.subscription?.unsubscribe();
    authListenerInitialized = false;
  };
}

/**
 * Look up email from handle on Supabase, then sign in with password.
 */
export async function login({ identifier, password }) {
  if (isSupabaseConfigured) {
    const raw = (identifier || "").trim();
    if (!raw || !password) {
      throw new Error("Incorrect email/username or password.");
    }

    let emailToUse = raw.toLowerCase();
    const isHandle = raw.startsWith("@") || !raw.includes("@");

    if (isHandle) {
      const cleanHandle = normalizeHandle(raw);
      if (!cleanHandle) {
        throw new Error("Incorrect email/username or password.");
      }

      let resolvedEmail = null;
      try {
        const { data: prof } = await supabase
          .from("profiles")
          .select("email")
          .eq("handle", cleanHandle)
          .maybeSingle();
        if (prof?.email) {
          resolvedEmail = prof.email;
        }
      } catch {
        // Fallback to RPC
      }

      if (!resolvedEmail) {
        try {
          const { data: rpcEmail } = await supabase.rpc("get_email_by_handle", {
            lookup_handle: cleanHandle,
          });
          if (typeof rpcEmail === "string" && rpcEmail.includes("@")) {
            resolvedEmail = rpcEmail;
          }
        } catch {
          // Ignore RPC absence
        }
      }

      if (!resolvedEmail) {
        throw new Error("Incorrect email/username or password.");
      }
      emailToUse = resolvedEmail;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailToUse,
      password,
    });

    if (error || !data?.session) {
      throw new Error("Incorrect email/username or password.");
    }

    const mapped = mapSupabaseSession(data.session);
    setSession(mapped);
    await syncSupabaseProfileRow(data.session.user);
    return mapped;
  }

  if (isBackendConfigured) {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.message || "Incorrect email/username or password.");
    }
    const session = await res.json();
    setSession(session);
    return session;
  }

  await new Promise((r) => setTimeout(r, 400));
  if (password === "error" || (password && password.length < 4)) {
    throw new Error("Incorrect email/username or password.");
  }
  const cleanId = (identifier || "nrs").replace(/^@/, "").trim();
  const session = {
    user: {
      id: "u1",
      username: cleanId,
      name: cleanId.charAt(0).toUpperCase() + cleanId.slice(1),
      email: cleanId.includes("@") ? cleanId : `${cleanId}@35mm.app`,
      isGuest: false,
    },
    token: "__DEV_MOCK_TOKEN_DO_NOT_SHIP__",
    loggedInAt: new Date().toISOString(),
  };
  setSession(session);
  return session;
}

/**
 * Sign up with Email/Password + validated @handle, updating public.profiles.handle cleanly.
 */
export async function signup({ username, email, password }) {
  const cleanHandle = normalizeHandle(username);
  if (cleanHandle.length < 3) {
    throw new Error("Handle must be at least 3 characters.");
  }
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  if (isSupabaseConfigured) {
    const cleanEmail = (email || "").trim().toLowerCase();

    // Check if handle is already taken in public.profiles
    try {
      const { data: existingHandle } = await supabase
        .from("profiles")
        .select("id")
        .eq("handle", cleanHandle)
        .maybeSingle();

      if (existingHandle?.id) {
        throw new Error(`@${cleanHandle} is already taken.`);
      }
    } catch (checkErr) {
      if (checkErr?.message?.includes("already taken")) throw checkErr;
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          handle: cleanHandle,
          full_name: cleanHandle,
        },
      },
    });

    if (error) {
      throw new Error(error.message || "Unable to create account.");
    }

    if (data?.user?.id) {
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(PENDING_HANDLE_KEY, cleanHandle);
        } catch {
          // ignore
        }
      }

      if (data.session) {
        // Update/insert public.profiles.handle cleanly
        const { error: upsertErr } = await supabase
          .from("profiles")
          .upsert(
            {
              id: data.user.id,
              handle: cleanHandle,
              display_name: cleanHandle,
              email: cleanEmail,
            },
            { onConflict: "id" }
          );

        if (upsertErr) {
          if (upsertErr.code === "23505") {
            throw new Error(`@${cleanHandle} is already taken.`);
          }
          if (upsertErr.code === "42703" || String(upsertErr.message || "").includes("email")) {
            const { error: retryErr } = await supabase
              .from("profiles")
              .upsert(
                {
                  id: data.user.id,
                  handle: cleanHandle,
                  display_name: cleanHandle,
                },
                { onConflict: "id" }
              );
            if (retryErr?.code === "23505") {
              throw new Error(`@${cleanHandle} is already taken.`);
            }
          }
        }

        if (typeof window !== "undefined") {
          localStorage.removeItem(PENDING_HANDLE_KEY);
        }
        const mapped = mapSupabaseSession(data.session);
        setSession(mapped);
        window.dispatchEvent(new CustomEvent("35mm:social-updated"));
        return mapped;
      }

      // Email confirmation required before active session
      return {
        pendingConfirmation: true,
        email: cleanEmail,
        user: { id: data.user.id, username: cleanHandle, email: cleanEmail },
      };
    }

    throw new Error("Unable to create account.");
  }

  if (isBackendConfigured) {
    const res = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.message || "Unable to create account.");
    }
    const session = await res.json();
    setSession(session);
    return session;
  }

  await new Promise((r) => setTimeout(r, 400));
  if (EXISTING_HANDLES.has(cleanHandle)) {
    throw new Error(`@${cleanHandle} is already taken.`);
  }
  const session = {
    user: {
      id: "u1",
      username: cleanHandle,
      name: cleanHandle.charAt(0).toUpperCase() + cleanHandle.slice(1),
      email: email || `${cleanHandle}@35mm.app`,
      isGuest: false,
    },
    token: "__DEV_MOCK_TOKEN_DO_NOT_SHIP__",
    loggedInAt: new Date().toISOString(),
  };
  setSession(session);
  return session;
}

/**
 * Trigger Google OAuth login/signup via Supabase, or local mock fallback when unconfigured.
 */
export async function loginWithGoogle(chosenHandle = null) {
  if (isSupabaseConfigured) {
    if (chosenHandle) {
      const cleaned = normalizeHandle(chosenHandle);
      if (cleaned.length < 3) {
        throw new Error("Handle must be at least 3 characters.");
      }
      // Verify handle availability before redirecting to Google
      try {
        const { data: existing } = await supabase
          .from("profiles")
          .select("id")
          .eq("handle", cleaned)
          .maybeSingle();
        if (existing?.id) {
          throw new Error(`@${cleaned} is already taken.`);
        }
      } catch (err) {
        if (err?.message?.includes("already taken")) throw err;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(PENDING_GOOGLE_HANDLE_KEY, cleaned);
      }
    }

    if (typeof window !== "undefined") {
      try {
        const { pathname, search } = window.location;
        if (pathname && pathname !== "/") {
          sessionStorage.setItem(PENDING_OAUTH_ROUTE_KEY, `${pathname}${search || ""}`);
        } else {
          sessionStorage.removeItem(PENDING_OAUTH_ROUTE_KEY);
        }
      } catch {
        // ignore storage errors
      }
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
      },
    });

    if (error) {
      if (typeof window !== "undefined") {
        try {
          sessionStorage.removeItem(PENDING_OAUTH_ROUTE_KEY);
        } catch {
          // ignore
        }
      }
      throw new Error(error.message || "Unable to connect with Google.");
    }
    return { redirecting: true, url: data?.url };
  }

  await new Promise((r) => setTimeout(r, 350));
  const handle = chosenHandle || "nrs";
  const session = {
    user: {
      id: "u1",
      username: handle,
      name: "Naresh",
      email: "naresh@google.com",
      isGuest: false,
      avatar:
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80",
    },
    token: "__DEV_MOCK_GOOGLE_TOKEN_DO_NOT_SHIP__",
    loggedInAt: new Date().toISOString(),
  };
  setSession(session);
  return session;
}

/**
 * Password recovery trigger
 */
export async function resetPassword(email) {
  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) throw new Error("Enter your account email.");

  if (isSupabaseConfigured) {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
    });
    if (error) throw new Error(error.message || "Unable to send recovery email.");
  }
  return { success: true };
}

/**
 * Guest Demo Mode (local mock user, no Supabase auth required)
 */
export async function continueAsGuest() {
  const session = {
    user: {
      id: "guest",
      username: "guest",
      name: "Guest Explorer",
      email: "guest@35mm.app",
      isGuest: true,
    },
    token: "__DEV_MOCK_GUEST_TOKEN_DO_NOT_SHIP__",
    loggedInAt: new Date().toISOString(),
  };
  setSession(session);
  return session;
}

export async function logout() {
  if (isSupabaseConfigured) {
    await supabase.auth.signOut().catch(() => {});
  } else if (isBackendConfigured) {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(PENDING_GOOGLE_HANDLE_KEY);
      localStorage.removeItem(PENDING_HANDLE_KEY);
      sessionStorage.removeItem(PENDING_OAUTH_ROUTE_KEY);
    } catch {
      // ignore
    }
  }
  setSession(null);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("35mm:logout"));
    window.dispatchEvent(new CustomEvent("35mm:social-updated"));
  }
}

export async function deleteAccount() {
  const currentSession = getSession();

  if (isSupabaseConfigured && currentSession?.user?.id && !currentSession.user.isGuest) {
    const { error: rpcErr } = await supabase.rpc("delete_own_account");
    if (rpcErr) {
      throw new Error(rpcErr.message || "Failed to delete account.");
    }
    await supabase.auth.signOut().catch(() => {});
  } else if (isBackendConfigured) {
    const res = await apiFetch("/api/auth/account", { method: "DELETE" });
    if (!res.ok) {
      throw new Error("Failed to delete account.");
    }
  } else {
    await new Promise((r) => setTimeout(r, 400));
  }

  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem("35mm-auth");
      sessionStorage.removeItem(PENDING_OAUTH_ROUTE_KEY);
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem("35mm_social_state");
      localStorage.removeItem("35mm_library");
      localStorage.removeItem("35mm_wrap_state");
      localStorage.removeItem("35mm_wrap_customization");
      localStorage.removeItem(PENDING_GOOGLE_HANDLE_KEY);
      localStorage.removeItem(PENDING_HANDLE_KEY);
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith("35mm") || key.startsWith("mv-user"))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
    setSession(null);
    window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: { session: null, deleted: true } }));
    window.dispatchEvent(new CustomEvent("35mm:logout"));
    window.dispatchEvent(new CustomEvent("35mm:auth-changed"));
  }
  return { success: true };
}

export function checkHandleAvailable(handle) {
  const clean = normalizeHandle(handle);
  if (!clean) return { valid: false, error: "" };
  if (clean.length < 3) return { valid: false, error: "Handle must be at least 3 characters" };
  if (!isSupabaseConfigured && EXISTING_HANDLES.has(clean)) {
    return { valid: false, error: `@${clean} is already taken` };
  }
  return { valid: true, error: "" };
}

export async function checkHandleRemoteAvailable(handle) {
  const clean = normalizeHandle(handle);
  if (!clean || clean.length < 3) return { valid: false, error: "Handle must be at least 3 characters" };
  if (!isSupabaseConfigured) return checkHandleAvailable(clean);

  try {
    const { data } = await supabase
      .from("profiles")
      .select("id")
      .eq("handle", clean)
      .maybeSingle();
    if (data?.id) {
      return { valid: false, error: `@${clean} is already taken` };
    }
    return { valid: true, error: "" };
  } catch {
    return { valid: true, error: "" };
  }
}

export function checkEmailAvailable(email) {
  const clean = (email || "").trim().toLowerCase();
  if (!clean) return { valid: false, error: "" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { valid: false, error: "Enter a valid email address" };
  }
  if (!isSupabaseConfigured && EXISTING_EMAILS.has(clean)) {
    return { valid: false, error: "Account already exists with this email" };
  }
  return { valid: true, error: "" };
}
