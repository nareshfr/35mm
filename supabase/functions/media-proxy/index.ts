// 35mm Server-Side TMDB & Trakt Proxy (Supabase Edge Function / Deno)
// Keeps TMDB_API_KEY and TRAKT_CLIENT_ID strictly on the server, never shipped to client JS.
// Route mapping for VITE_API_BASE_URL:
//   GET /api/tmdb/*   -> https://api.themoviedb.org/3/*
//   GET /api/trakt/*  -> https://api.trakt.tv/*

// @ts-expect-error Deno global available at runtime in Supabase Edge Functions
const TMDB_API_KEY = Deno.env.get("TMDB_API_KEY") ?? "";
// @ts-expect-error Deno global available at runtime
const TRAKT_CLIENT_ID = Deno.env.get("TRAKT_CLIENT_ID") ?? "";
// @ts-expect-error Deno global available at runtime
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "*";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

// @ts-expect-error Deno.serve available at runtime
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  const tmdbPrefix = "/api/tmdb/";
  const traktPrefix = "/api/trakt/";

  if (url.pathname.startsWith(tmdbPrefix)) {
    if (!TMDB_API_KEY) {
      return new Response(JSON.stringify({ error: "TMDB proxy not configured" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const upstreamPath = url.pathname.slice(tmdbPrefix.length).replace(/\.\./g, "");
    const upstreamUrl = new URL(`https://api.themoviedb.org/3/${upstreamPath}`);
    url.searchParams.forEach((v, k) => upstreamUrl.searchParams.set(k, v));
    upstreamUrl.searchParams.set("api_key", TMDB_API_KEY);

    const upstream = await fetch(upstreamUrl.toString());
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  }

  if (url.pathname.startsWith(traktPrefix)) {
    if (!TRAKT_CLIENT_ID) {
      return new Response(JSON.stringify({ error: "Trakt proxy not configured" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const upstreamPath = url.pathname.slice(traktPrefix.length).replace(/\.\./g, "");
    const upstreamUrl = new URL(`https://api.trakt.tv/${upstreamPath}`);
    url.searchParams.forEach((v, k) => upstreamUrl.searchParams.set(k, v));

    const upstream = await fetch(upstreamUrl.toString(), {
      headers: {
        "Content-Type": "application/json",
        "trakt-api-version": "2",
        "trakt-api-key": TRAKT_CLIENT_ID,
      },
    });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    });
  }

  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
