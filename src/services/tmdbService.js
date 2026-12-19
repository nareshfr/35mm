/**
 * Centralized TMDB transport client.
 *
 * Routes TMDB requests through the `/api/tmdb` Vercel serverless proxy in production
 * (preventing mobile ISP blocks/throttling), falling back to direct `api.themoviedb.org`
 * in local `vite dev` when `/api/tmdb` isn't running. Enforces an 8s AbortController timeout.
 */

import { API_BASE_URL, TMDB_API_KEY, getAuthHeaders } from "./apiConfig.js";

export const TMDB_TIMEOUT_MS = 8000;

async function fetchJsonWithTimeout(url, options = {}, externalSignal = null, timeoutMs = TMDB_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const contentType = res.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    if (!res.ok) {
      return { ok: false, status: res.status, isJson, data: null };
    }
    if (!isJson) {
      return { ok: false, status: res.status, isJson: false, data: null };
    }
    const data = await res.json();
    return { ok: true, status: res.status, isJson: true, data };
  } catch (err) {
    if (err?.name === "AbortError" && externalSignal?.aborted) {
      throw err;
    }
    return { ok: false, status: 0, isJson: false, data: null };
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export function buildTmdbProxyUrl(path, queryParams = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const params = new URLSearchParams();
  params.set("path", cleanPath);
  Object.entries(queryParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  });
  return `/api/tmdb?${params.toString()}`;
}

export function buildDirectTmdbUrl(path, queryParams = {}) {
  if (!TMDB_API_KEY) return null;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const params = new URLSearchParams();
  Object.entries(queryParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  });
  params.set("api_key", TMDB_API_KEY);
  return `https://api.themoviedb.org/3${cleanPath}?${params.toString()}`;
}

/**
 * Fetch TMDB JSON safely via `/api/tmdb` proxy (with local Vite dev fallback to direct TMDB).
 */
export async function fetchTmdbJson(path, queryParams = {}, { signal = null, timeoutMs = TMDB_TIMEOUT_MS } = {}) {
  if (signal?.aborted) return null;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const isDev = Boolean(import.meta.env?.DEV);

  // 1. Custom backend proxy if explicitly configured
  if (API_BASE_URL) {
    const params = new URLSearchParams();
    Object.entries(queryParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    });
    const qs = params.toString();
    const backendUrl = `${API_BASE_URL}/api/tmdb${cleanPath}${qs ? `?${qs}` : ""}`;
    const res = await fetchJsonWithTimeout(
      backendUrl,
      { headers: getAuthHeaders() },
      signal,
      timeoutMs
    );
    if (res.ok) return res.data;
  }

  // 2. Primary route: same-origin Vercel serverless `/api/tmdb`
  const proxyUrl = buildTmdbProxyUrl(cleanPath, queryParams);
  const proxyRes = await fetchJsonWithTimeout(proxyUrl, {}, signal, timeoutMs);
  if (proxyRes.ok) {
    return proxyRes.data;
  }

  // 3. Local `vite dev` fallback when `/api/tmdb` is absent (returns 404 or SPA HTML)
  if (isDev && (!proxyRes.isJson || proxyRes.status === 404) && TMDB_API_KEY) {
    const directUrl = buildDirectTmdbUrl(cleanPath, queryParams);
    if (directUrl) {
      const directRes = await fetchJsonWithTimeout(directUrl, {}, signal, timeoutMs);
      if (directRes.ok) return directRes.data;
    }
  }

  return null;
}
