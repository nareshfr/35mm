import { fetchTmdbJson } from "./tmdbService.js";
import { getTmdbImageUrl } from "../lib/tmdb.js";
import { TMDB_GENRE_MAP } from "../utils/tmdbGenres.js";
import { features, formatOf, tmdbIdOf } from "../utils/tasteComparison.js";
import { isScreenTitle, mediaIdentity, pickSeeds, preference } from "../utils/fusionRecommendations.js";
import { withTasteMetadata } from "./tasteMetadata.js";

const cache = new Map();
const pending = new Map();
const endpoint = item => formatOf(item) === "Shows" ? "tv" : "movie";

// Cache only public TMDB responses. A pair's ranking always uses the current libraries.
function query(path, params) {
  const key = JSON.stringify([path, params]);
  const cached = cache.get(key);
  if (cached?.expires > Date.now()) return cached.results;
  if (pending.has(key)) return pending.get(key);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  const request = fetchTmdbJson(path, params, { signal: controller.signal })
    .then(data => {
      if (!Array.isArray(data?.results)) return null;
      if (cache.size >= 80) cache.delete(cache.keys().next().value);
      cache.set(key, { results: data.results, expires: Date.now() + 10 * 60_000 });
      return data.results;
    })
    .catch(() => null)
    .finally(() => { clearTimeout(timer); pending.delete(key); });
  pending.set(key, request);
  return request;
}

function strongest(values) {
  const counts = new Map();
  for (const [tag, weight] of values) {
    if (tag) counts.set(tag, (counts.get(tag) || 0) + weight);
  }
  return [...counts].sort(([x,a], [y,b]) => b - a || x.localeCompare(y))[0]?.[0];
}

function genreFor(type, label) {
  if (type === "tv") {
    if (["action", "adventure"].includes(label)) return 10759;
    if (["sci-fi", "fantasy"].includes(label)) return 10765;
  }
  if (label === "anime") return 16;
  if (label === "historical drama") return 36;
  return Object.keys(TMDB_GENRE_MAP).find(id => TMDB_GENRE_MAP[id].toLowerCase() === label);
}

function sources(items) {
  const liked = items.filter(i => isScreenTitle(i) && preference(i));
  if (!liked.length) return [];
  const queries = pickSeeds(liked).map(item => ({
    type: endpoint(item), path: "/" + endpoint(item) + "/" + tmdbIdOf(item) + "/recommendations",
    params: {}, seed: mediaIdentity(item),
  }));
  // Also discover titles for older imports without provider IDs.
  const type = strongest(liked.map(i => [endpoint(i), preference(i)]));
  const group = liked.filter(i => endpoint(i) === type);
  const language = strongest(group.map(i => [features(i).languages[0], preference(i)]));
  const genre = strongest(group.flatMap(i => features(i).genres.map(g => [g, preference(i)])));
  const genreId = genreFor(type, genre);
  const params = { include_adult: "false", "vote_count.gte": 25 };
  if (genreId) params.with_genres = genreId;
  if (/^[a-z]{2}$/.test(language || "")) params.with_original_language = language;
  if (genreId || params.with_original_language) queries.push({ type, path: "/discover/" + type, params });
  return queries;
}

function mapResult(row, type) {
  const tv = type === "tv";
  const title = tv ? row.name : row.title;
  const date = tv ? row.first_air_date : row.release_date;
  if (!row.id || row.adult || !title || !date || date > new Date().toISOString().slice(0, 10)) return null;
  const mediaType = tv ? "show" : "movie";
  return withTasteMetadata({
    id: "tmdb-" + (tv ? "s-" : "m-") + row.id,
    mediaKey: "tmdb:" + mediaType + ":" + row.id,
    tmdbId: row.id, title, mediaType, category: tv ? "Shows" : "Movies",
    year: Number(date.slice(0, 4)), overview: row.overview,
    genres: (row.genre_ids || []).map(id => TMDB_GENRE_MAP[id]).filter(Boolean),
    originalLanguage: row.original_language, originCountries: row.origin_country || [],
    poster: getTmdbImageUrl(row.poster_path), backdrop: getTmdbImageUrl(row.backdrop_path, "w1280"),
    voteCount: Number(row.vote_count) || 0, relatedTo: [],
  });
}

export async function discoverFusion(mine, theirs) {
  const left = sources(mine), right = sources(theirs);
  const requests = [...left, ...right];
  // Search for a crossover as well as neighbors of each person's top titles.
  const a = left.find(q => q.params.with_genres);
  const b = right.find(q => q.params.with_genres);
  if (a && b && a.type === b.type && a.params.with_genres !== b.params.with_genres) {
    const genres = [a.params.with_genres, b.params.with_genres].sort().join(",");
    requests.push({ type: a.type, path: a.path, params: {
      include_adult: "false", "vote_count.gte": 25, with_genres: genres,
    } });
  }
  const results = await Promise.all(requests.map(q => query(q.path, q.params)));
  const pool = new Map();
  results.forEach((rows, index) => {
    const { type, seed } = requests[index];
    for (const row of rows || []) {
      const item = mapResult(row, type);
      if (!item) continue;
      if (!pool.has(item.mediaKey)) pool.set(item.mediaKey, item);
      const links = pool.get(item.mediaKey).relatedTo;
      if (seed && !links.includes(seed)) links.push(seed);
    }
  });
  return { items: [...pool.values()], unavailable: requests.length > 0 && results.every(rows => !rows) };
}
