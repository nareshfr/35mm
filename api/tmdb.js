const TMDB_UPSTREAM_BASE = "https://api.themoviedb.org/3";
const TMDB_TIMEOUT_MS = 8000;
const ALLOWED_TMDB_PREFIXES = new Set([
  "search",
  "movie",
  "tv",
  "trending",
  "discover",
  "find",
  "genre",
  "person",
  "configuration",
]);

function resolveTmdbPath(req) {
  const reqUrl = new URL(req.url || "/", "https://localhost");
  const rawQueryPath = req.query?.path ?? reqUrl.searchParams.get("path");
  let rawPath = "";

  if (Array.isArray(rawQueryPath)) {
    rawPath = rawQueryPath.join("/");
  } else if (typeof rawQueryPath === "string" && rawQueryPath.trim()) {
    rawPath = rawQueryPath.trim();
  } else if (reqUrl.pathname && reqUrl.pathname.startsWith("/api/tmdb/")) {
    rawPath = reqUrl.pathname.slice("/api/tmdb".length);
  }

  const cleanPath = `/${rawPath.replace(/^\/+/, "").replace(/\/+/g, "/")}`;
  if (
    !rawPath ||
    cleanPath.includes("://") ||
    cleanPath.includes("..") ||
    cleanPath.includes("\\") ||
    cleanPath.includes("@") ||
    !/^\/[a-z0-9_/-]+$/i.test(cleanPath)
  ) {
    return null;
  }

  const firstSegment = cleanPath.split("/").filter(Boolean)[0]?.toLowerCase() || "";
  if (!ALLOWED_TMDB_PREFIXES.has(firstSegment)) {
    return null;
  }

  return { cleanPath, reqUrl };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = (process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(500).json({ error: "TMDB API key not configured" });
  }

  const resolved = resolveTmdbPath(req);
  if (!resolved) {
    return res.status(400).json({ error: "Invalid TMDB endpoint path" });
  }

  const { cleanPath, reqUrl } = resolved;
  const upstreamParams = new URLSearchParams();
  reqUrl.searchParams.forEach((value, key) => {
    if (key !== "path" && key !== "api_key" && value !== "") {
      upstreamParams.set(key, value);
    }
  });
  upstreamParams.set("api_key", apiKey);

  const upstreamUrl = `${TMDB_UPSTREAM_BASE}${cleanPath}?${upstreamParams.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TMDB_TIMEOUT_MS);

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    const contentType = upstreamRes.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await upstreamRes.json()
      : { error: "Unexpected non-JSON response from TMDB" };

    if (upstreamRes.ok) {
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    }
    return res.status(upstreamRes.status).json(payload);
  } catch (err) {
    if (err?.name === "AbortError") {
      return res.status(504).json({ error: "TMDB upstream timeout" });
    }
    return res.status(502).json({ error: "TMDB upstream unavailable" });
  } finally {
    clearTimeout(timer);
  }
}
