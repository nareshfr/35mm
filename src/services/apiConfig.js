/**
 * Centralized API configuration for 35mm.
 *
 * When migrating to a real backend, set VITE_API_BASE_URL in production builds
 * and leave VITE_TMDB_API_KEY / VITE_TRAKT_CLIENT_ID empty so keys remain server-side.
 * All service modules should import config & helpers from this file.
 */

/** Base URL for backend REST/Edge proxy API (empty = local fallback / direct public calls) */
export const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

export const isBackendConfigured = Boolean(API_BASE_URL);

/** TMDB v3 API key (only used when API_BASE_URL is unset) */
export const TMDB_API_KEY = (import.meta.env?.VITE_TMDB_API_KEY || "").trim();

/** Trakt.tv public Client ID (only used when API_BASE_URL is unset) */
export const TRAKT_CLIENT_ID = (import.meta.env?.VITE_TRAKT_CLIENT_ID || "").trim();

/**
 * Returns auth headers for backend API calls.
 * Never transmits dev mock tokens over the wire.
 */
export function getAuthHeaders() {
  try {
    const raw = localStorage.getItem("35mm_auth_session");
    const session = raw ? JSON.parse(raw) : null;
    const token = session?.token;
    if (token && typeof token === "string" && !token.startsWith("__DEV_MOCK_")) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // Ignore parse errors
  }
  return {};
}

/**
 * Backend fetch wrapper using httpOnly credentials and bearer auth when configured.
 */
export async function apiFetch(path, options = {}) {
  if (!API_BASE_URL) {
    throw new Error("Backend API_BASE_URL is not configured.");
  }
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return fetch(`${API_BASE_URL}${cleanPath}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });
}

/**
 * Builds a TMDB URL routed through the `/api/tmdb` proxy in production
 * (or custom backend proxy), falling back to `api.themoviedb.org/3` only in local dev.
 */
export function buildTmdbUrl(path, queryParams = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const params = new URLSearchParams();
  Object.entries(queryParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  });

  if (API_BASE_URL) {
    const qs = params.toString();
    return `${API_BASE_URL}/api/tmdb${cleanPath}${qs ? `?${qs}` : ""}`;
  }

  if (!import.meta.env?.DEV) {
    params.set("path", cleanPath);
    return `/api/tmdb?${params.toString()}`;
  }

  if (!TMDB_API_KEY) return null;
  params.set("api_key", TMDB_API_KEY);
  return `https://api.themoviedb.org/3${cleanPath}?${params.toString()}`;
}

/**
 * Builds a Trakt URL + headers routed through the backend proxy if configured,
 * or directly against api.trakt.tv if running standalone with a local client ID.
 * Returns null when neither proxy nor client ID is available.
 */
export function buildTraktRequest(endpoint, queryParams = {}) {
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const params = new URLSearchParams();
  Object.entries(queryParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();

  if (API_BASE_URL) {
    return {
      url: `${API_BASE_URL}/api/trakt${cleanEndpoint}${qs ? `?${qs}` : ""}`,
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
    };
  }

  const cleanId = TRAKT_CLIENT_ID;
  if (!cleanId || cleanId === "your_trakt_client_id_here" || cleanId === "35mm-public-client-id") {
    return null;
  }

  return {
    url: `https://api.trakt.tv${cleanEndpoint}${qs ? `?${qs}` : ""}`,
    headers: {
      "Content-Type": "application/json",
      "trakt-api-version": "2",
      "trakt-api-key": cleanId,
    },
  };
}
