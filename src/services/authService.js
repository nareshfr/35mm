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
  "nrs@35mm.social",
  "demo@35mm.social",
  "user@example.com",
  "admin@35mm.social",
]);

const OWN_PROFILE_COLUMNS =
  "id, handle, display_name, avatar_url, age, gender, onboarding_completed";

function normalizeHandle(raw) {
  return (raw || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "");
}

function mapSupabaseSession(sbSession, profileRow = null) {
  if (!sbSession?.user) return null;
  const u = sbSession.user;
  const meta = u.user_metadata || {};
  const emailName = u.email ? u.email.split("@")[0] : "";
  const rawMetaName = String(meta.full_name || meta.name || "").trim();
  const handle =
    normalizeHandle(
      profileRow?.handle || meta.handle || meta.preferred_username || emailName
    ) || `user_${u.id.replace(/-/g, "").slice(0, 8)}`;
  const displayName =
    profileRow?.display_name !== undefined && profileRow?.display_name !== null
      ? String(profileRow.display_name).trim() || rawMetaName
      : rawMetaName;
  const avatarUrl = profileRow?.avatar_url || meta.avatar_url || meta.picture || "";

  return {
    user: {
      id: u.id,
      username: handle,
      handle,
      name: displayName,
      display_name: displayName,
      email: u.email || "",
      avatar: avatarUrl,
      avatar_url: avatarUrl,
      age: profileRow?.age ?? null,
      gender: profileRow?.gender ?? null,
      onboarding_completed:
        typeof profileRow?.onboarding_completed === "boolean"
          ? profileRow.onboarding_completed
          : null,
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
 * Ensures a row in public.profiles exists for a signed-in Supabase user,
 * hydrates display_name, handle, avatar_url, age, onboarding_completed from Postgres,
 * and applies any chosen handle from signup/Google OAuth flow.
 */
async function syncSupabaseProfileRow(sbUser, explicitHandle = null) {
  if (!isSupabaseConfigured || !sbUser?.id) return null;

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
    let { data: existing, error: fetchErr } = await supabase
      .from("profiles")
      .select(OWN_PROFILE_COLUMNS)
      .eq("id", sbUser.id)
      .maybeSingle();

    if (fetchErr && fetchErr.code === "42703") {
      ({ data: existing } = await supabase
        .from("profiles")
        .select("id, handle, display_name, avatar_url, age, onboarding_completed")
        .eq("id", sbUser.id)
        .maybeSingle());
      if (!existing) {
        ({ data: existing } = await supabase
          .from("profiles")
          .select("id, handle, display_name, avatar_url")
          .eq("id", sbUser.id)
          .maybeSingle());
      }
    }

    let finalProfile = existing || null;

    if (!existing) {
      const initialDisplayName = String(meta.full_name || meta.name || "").trim();
      const payload = {
        id: sbUser.id,
        handle: safeHandle,
        display_name: initialDisplayName,
        avatar_url: meta.avatar_url || meta.picture || null,
        email: sbUser.email || null,
        onboarding_completed: false,
      };
      let { data: inserted, error } = await supabase
        .from("profiles")
        .insert(payload)
        .select(OWN_PROFILE_COLUMNS)
        .maybeSingle();

      // Fallback if DB profiles table lacks email or onboarding_completed column
      if (error && error.code === "42703") {
        const { email: _ignoredEmail, onboarding_completed: _ignoredFlag, ...minimalPayload } = payload;
        ({ data: inserted, error } = await supabase
          .from("profiles")
          .insert(minimalPayload)
          .select("id, handle, display_name, avatar_url")
          .maybeSingle());
      }
      // If handle collided on new OAuth/signup, retry with unique suffix
      if (error?.code === "23505") {
        const suffixHandle = `${safeHandle.slice(0, 18)}_${sbUser.id.slice(0, 4)}`;
        const { email: _ignored, ...withoutEmail } = payload;
        ({ data: inserted } = await supabase
          .from("profiles")
          .insert({ ...withoutEmail, handle: suffixHandle })
          .select(OWN_PROFILE_COLUMNS)
          .maybeSingle());
      }

      finalProfile = inserted || {
        id: sbUser.id,
        handle: safeHandle,
        display_name: initialDisplayName,
        avatar_url: meta.avatar_url || meta.picture || null,
        age: null,
        onboarding_completed: false,
      };
    } else if (pendingHandle && existing.handle !== safeHandle) {
      const { data: updated } = await supabase
        .from("profiles")
        .update({ handle: safeHandle })
        .eq("id", sbUser.id)
        .select(OWN_PROFILE_COLUMNS)
        .maybeSingle();
      if (updated) finalProfile = updated;
    }

    if (typeof window !== "undefined") {
      localStorage.removeItem(PENDING_GOOGLE_HANDLE_KEY);
      localStorage.removeItem(PENDING_HANDLE_KEY);
      window.dispatchEvent(new CustomEvent("35mm:social-updated"));
    }

    return finalProfile;
  } catch (err) {
    console.warn("[authService] syncSupabaseProfileRow skipped:", err?.message || err);
    return null;
  }
}

let authListenerInitialized = false;

function stripAuthUrlHash() {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);
  const hadOAuthParams =
    params.has("code") ||
    params.has("state") ||
    params.has("error") ||
    params.has("error_description");
  if (hadOAuthParams) {
    params.delete("code");
    params.delete("state");
    params.delete("error");
    params.delete("error_description");
  }
  const nextSearch = params.toString() ? `?${params.toString()}` : "";
  const cleanUrl = `${pathname || "/"}${nextSearch}`;
  if (hash || hadOAuthParams) {
    window.history.replaceState(null, "", cleanUrl);
  }
}

function restorePendingOAuthRoute() {
  if (typeof window === "undefined") return;
  try {
    const savedRoute = sessionStorage.getItem(PENDING_OAUTH_ROUTE_KEY);
    if (savedRoute) {
      sessionStorage.removeItem(PENDING_OAUTH_ROUTE_KEY);
      if (savedRoute.startsWith("/")) {
        const cleanSaved = savedRoute.split("#")[0] || "/";
        window.history.replaceState(null, "", cleanSaved);
        window.dispatchEvent(new PopStateEvent("popstate"));
        return;
      }
    }
  } catch {
    // ignore storage/history errors
  }
  stripAuthUrlHash();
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
        restorePendingOAuthRoute();
        const profileRow = await syncSupabaseProfileRow(data.session.user);
        if (!active) return;
        setSession(mapSupabaseSession(data.session, profileRow));
      } else {
        stripAuthUrlHash();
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
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") {
        restorePendingOAuthRoute();
      }
      let profileRow = null;
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "INITIAL_SESSION") {
        profileRow = await syncSupabaseProfileRow(sbSession.user);
      }
      if (!active) return;
      setSession(mapSupabaseSession(sbSession, profileRow));
    } else if (event === "SIGNED_OUT") {
      stripAuthUrlHash();
      setSession(null);
      window.dispatchEvent(new CustomEvent("35mm:logout"));
    } else if (event === "INITIAL_SESSION") {
      stripAuthUrlHash();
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

    const profileRow = await syncSupabaseProfileRow(data.session.user);
    const mapped = mapSupabaseSession(data.session, profileRow);
    setSession(mapped);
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
  const cleanId = (identifier || "explorer").replace(/^@/, "").trim();
  const session = {
    user: {
      id: "u1",
      username: cleanId,
      name: cleanId.charAt(0).toUpperCase() + cleanId.slice(1),
      email: cleanId.includes("@") ? cleanId : `${cleanId}@35mm.social`,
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
        // Update/insert public.profiles cleanly with onboarding_completed: false
        let { data: upsertedRow, error: upsertErr } = await supabase
          .from("profiles")
          .upsert(
            {
              id: data.user.id,
              handle: cleanHandle,
              display_name: "",
              email: cleanEmail,
              onboarding_completed: false,
            },
            { onConflict: "id" }
          )
          .select(OWN_PROFILE_COLUMNS)
          .maybeSingle();

        if (upsertErr) {
          if (upsertErr.code === "23505") {
            throw new Error(`@${cleanHandle} is already taken.`);
          }
          if (upsertErr.code === "42703") {
            const { data: retryData, error: retryErr } = await supabase
              .from("profiles")
              .upsert(
                {
                  id: data.user.id,
                  handle: cleanHandle,
                  display_name: "",
                },
                { onConflict: "id" }
              )
              .select("id, handle, display_name, avatar_url")
              .maybeSingle();
            if (retryErr?.code === "23505") {
              throw new Error(`@${cleanHandle} is already taken.`);
            }
            upsertedRow = retryData
              ? { ...retryData, age: null, onboarding_completed: false }
              : null;
          }
        }

        if (typeof window !== "undefined") {
          localStorage.removeItem(PENDING_HANDLE_KEY);
        }
        const profileRow = upsertedRow || {
          id: data.user.id,
          handle: cleanHandle,
          display_name: "",
          avatar_url: null,
          age: null,
          onboarding_completed: false,
        };
        const mapped = mapSupabaseSession(data.session, profileRow);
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
      email: email || `${cleanHandle}@35mm.social`,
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
  const handle = chosenHandle || "explorer";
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
      email: "guest@35mm.social",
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

export async function checkHandleRemoteAvailable(handle, excludeUserId = null) {
  const clean = normalizeHandle(handle);
  if (!clean || clean.length < 3) return { valid: false, error: "Handle must be at least 3 characters" };
  if (!/^[a-z0-9_]+$/.test(clean)) {
    return { valid: false, error: "Use lowercase letters, numbers, and underscores only" };
  }
  if (!isSupabaseConfigured) return checkHandleAvailable(clean);

  try {
    const { data } = await supabase
      .from("profiles")
      .select("id")
      .eq("handle", clean)
      .maybeSingle();
    if (data?.id && (!excludeUserId || data.id !== excludeUserId)) {
      return { valid: false, error: `@${clean} is already taken` };
    }
    return { valid: true, error: "" };
  } catch {
    return { valid: true, error: "" };
  }
}

const ALLOWED_GENDERS = new Set(["Prefer not to say", "Male", "Female", "Non-binary"]);

/**
 * Fetch the signed-in user's own profile row including private age, gender & onboarding status.
 */
export async function getOwnProfileForOnboarding() {
  if (!isSupabaseConfigured) return null;
  const { data: sessionData } = await supabase.auth.getSession();
  const sbSession = sessionData?.session;
  const sbUser = sbSession?.user;
  if (!sbUser?.id) return null;

  let { data: row, error } = await supabase
    .from("profiles")
    .select(OWN_PROFILE_COLUMNS)
    .eq("id", sbUser.id)
    .maybeSingle();

  if (error && error.code === "42703") {
    ({ data: row, error } = await supabase
      .from("profiles")
      .select("id, handle, display_name, avatar_url, age, onboarding_completed")
      .eq("id", sbUser.id)
      .maybeSingle());
    if (error && error.code === "42703") {
      ({ data: row } = await supabase
        .from("profiles")
        .select("id, handle, display_name, avatar_url")
        .eq("id", sbUser.id)
        .maybeSingle());
    }
  }

  if (!row) {
    row = await syncSupabaseProfileRow(sbUser);
  }

  if (row) {
    const meta = sbUser.user_metadata || {};
    const hydratedRow = {
      ...row,
      display_name: row.display_name || String(meta.full_name || meta.name || "").trim(),
      avatar_url: row.avatar_url || meta.avatar_url || meta.picture || null,
    };
    setSession(mapSupabaseSession(sbSession, hydratedRow));
    return hydratedRow;
  }

  return null;
}

/**
 * Complete 1-step onboarding by persisting display_name, handle, age, private gender, avatar_url, and onboarding_completed=true.
 */
export async function completeOnboarding({
  display_name,
  handle,
  age,
  gender = "Prefer not to say",
  avatar_url = null,
}) {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase auth is not configured.");
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const sbSession = sessionData?.session;
  const sbUser = sbSession?.user;
  if (!sbUser?.id) {
    throw new Error("Please sign in to complete setup.");
  }

  const cleanName = String(display_name || "").trim();
  if (!cleanName) {
    throw new Error("Name is required.");
  }

  const cleanHandle = normalizeHandle(handle);
  if (cleanHandle.length < 3 || !/^[a-z0-9_]+$/.test(cleanHandle)) {
    throw new Error("Username must be at least 3 lowercase letters, numbers, or underscores.");
  }

  const parsedAge = Number(age);
  if (!Number.isInteger(parsedAge) || parsedAge < 13 || parsedAge > 120) {
    throw new Error("Age must be between 13 and 120.");
  }

  const safeGender = ALLOWED_GENDERS.has(gender) ? gender : "Prefer not to say";

  const updatePayload = {
    display_name: cleanName,
    handle: cleanHandle,
    age: parsedAge,
    gender: safeGender,
    onboarding_completed: true,
    updated_at: new Date().toISOString(),
  };

  if (avatar_url && typeof avatar_url === "string" && avatar_url.trim()) {
    updatePayload.avatar_url = avatar_url.trim();
  }

  let { data: updated, error } = await supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", sbUser.id)
    .select(OWN_PROFILE_COLUMNS)
    .single();

  // Fallback gracefully if `gender` column migration has not been applied yet
  if (error && error.code === "42703") {
    const { gender: _ignoredGender, ...withoutGender } = updatePayload;
    ({ data: updated, error } = await supabase
      .from("profiles")
      .update(withoutGender)
      .eq("id", sbUser.id)
      .select("id, handle, display_name, avatar_url, age, onboarding_completed")
      .single());
  }

  if (error) {
    if (error.code === "23505") {
      throw new Error(`@${cleanHandle} is already taken.`);
    }
    throw new Error(error.message || "Failed to save profile setup.");
  }

  setSession(mapSupabaseSession(sbSession, updated));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("35mm:social-updated"));
  }
  return updated;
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
