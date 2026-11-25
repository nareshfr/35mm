/**
 * Auth Service Stub for 35mm
 * Manages user authentication, sessions, and guest mode.
 * Persists session state to localStorage.
 * Ready for REST API / Supabase / Firebase drop-in replacement.
 */

import { apiFetch, isBackendConfigured } from "./apiConfig";

/** @migration → httpOnly JWT cookie (server-issued, never client-readable) */
const AUTH_STORAGE_KEY = "35mm_auth_session";
const AUTH_EVENT = "35mm:auth-changed";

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

export function getSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
  window.dispatchEvent(new CustomEvent(AUTH_EVENT));
}

export async function login({ identifier, password }) {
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

export async function signup({ username, email, password }) {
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
  const cleanHandle = (username || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (cleanHandle.length < 3) {
    throw new Error("Handle must be at least 3 characters.");
  }
  if (EXISTING_HANDLES.has(cleanHandle)) {
    throw new Error(`@${cleanHandle} is already taken.`);
  }
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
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

export async function loginWithGoogle(chosenHandle = null) {
  await new Promise((r) => setTimeout(r, 350));
  const handle = chosenHandle || "nrs";
  const session = {
    user: {
      id: "u1",
      username: handle,
      name: "Naresh",
      email: "naresh@google.com",
      isGuest: false,
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80",
    },
    token: "__DEV_MOCK_GOOGLE_TOKEN_DO_NOT_SHIP__",
    loggedInAt: new Date().toISOString(),
  };
  setSession(session);
  return session;
}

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
  if (isBackendConfigured) {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  }
  setSession(null);
}

export async function deleteAccount() {
  if (isBackendConfigured) {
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
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem("35mm_social_state");
      localStorage.removeItem("35mm_library");
      localStorage.removeItem("35mm_wrap_state");
      localStorage.removeItem("35mm_wrap_customization");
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
  const clean = (handle || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!clean) return { valid: false, error: "" };
  if (clean.length < 3) return { valid: false, error: "Handle must be at least 3 characters" };
  if (EXISTING_HANDLES.has(clean)) return { valid: false, error: `@${clean} is already taken` };
  return { valid: true, error: "" };
}

export function checkEmailAvailable(email) {
  const clean = (email || "").trim().toLowerCase();
  if (!clean) return { valid: false, error: "" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { valid: false, error: "Enter a valid email address" };
  }
  if (EXISTING_EMAILS.has(clean)) {
    return { valid: false, error: "Account already exists with this email" };
  }
  return { valid: true, error: "" };
}
