import { fetchTmdbJson } from "./tmdbService.js";
import { formatOf, tmdbIdOf } from "../utils/tasteComparison.js";

// Cache public title metadata only, never user IDs, ratings or library records.
const cache = new Map();
const pending = new Map();
function pathFor(item) {
  const id = tmdbIdOf(item);
  const fmt = formatOf(item);
  if (!id || !["Movies", "Shows"].includes(fmt)) return null;
  return "/" + (fmt === "Shows" ? "tv" : "movie") + "/" + id;
}

function cached(path) {
  if (!cache.has(path)) {
    try {
      cache.set(path, JSON.parse(sessionStorage.getItem("35mm-taste:" + path)) || null);
    } catch { cache.set(path, null); }
  }
  return cache.get(path);
}

export function rememberTitle(path, data) {
  const metadata = {
    originalLanguage: data.original_language,
    originCountries: data.origin_country?.length ? data.origin_country : data.production_countries?.map(c => c.iso_3166_1),
    keywords: (data.keywords?.keywords || data.keywords?.results || []).slice(0, 12).map(k => k.name),
    creators: (data.created_by?.length ? data.created_by : data.credits?.crew?.filter(c => c.job === "Director") || [])
      .slice(0, 5).map(c => c.name),
  };
  if (metadata.originalLanguage) {
    cache.set(path, metadata);
    try { sessionStorage.setItem("35mm-taste:" + path, JSON.stringify(metadata)); } catch { /* memory only */ }
  }
  return metadata;
}

export function withTasteMetadata(item) {
  const path = pathFor(item);
  const data = path && cached(path);
  if (!data) return item;
  return {
    ...item,
    originalLanguage: item.originalLanguage || data.originalLanguage,
    originCountries: item.originCountries?.length ? item.originCountries : data.originCountries,
    keywords: item.keywords?.length ? item.keywords : data.keywords,
    creators: data.creators?.length ? data.creators : item.creators,
  };
}

// Interleave both libraries under one deadline. Do not send titles or user data to TMDB.
export async function enrichComparison(a, b) {
  // Spread a stable sample over the catalog instead of taking the first IDs.
  const sample = items => {
    const paths = [...new Set(items.filter(i => !i.originalLanguage || !i.keywords?.length)
      .map(pathFor).filter(Boolean))].sort();
    const count = Math.min(12, paths.length);
    return Array.from({ length: count }, (_, n) => paths[Math.floor((n + 0.5) * paths.length / count)])
      .filter(path => !cached(path));
  };
  const left = sample(a), right = sample(b);
  const queue = [...new Set(Array.from({ length: 12 }, (_, n) => [left[n], right[n]]).flat().filter(Boolean))];
  if (!queue.length) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);
  async function worker() {
    while (queue.length && !controller.signal.aborted) {
      const path = queue.shift();
      if (!pending.has(path)) {
        pending.set(path, fetchTmdbJson(path, { append_to_response: "keywords" }, { signal: controller.signal })
          .then(data => { if (data) rememberTitle(path, data); })
          .catch(() => {})
          .finally(() => pending.delete(path)));
      }
      await pending.get(path);
    }
  }
  try { await Promise.all(Array.from({ length: 4 }, worker)); }
  finally { clearTimeout(timer); }
}
