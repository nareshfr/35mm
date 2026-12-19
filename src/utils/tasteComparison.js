import weights from "../../backend/taste_weights.json" with { type: "json" };

export const formats = ["Movies", "Shows", "Books", "Manga"];
const clean = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const tags = value => [...new Set((Array.isArray(value) ? value : [value])
  .map(v => clean(v?.name ?? v)).filter(v => v && !["unknown", "n/a", "und", "xx", "director"].includes(v)))];

export function formatOf(item) {
  const raw = clean(item.category || item.mediaType || item.media_type);
  if (/show|tv|series/.test(raw)) return "Shows";
  if (/book/.test(raw)) return "Books";
  if (/manga|comic|manhwa/.test(raw)) return "Manga";
  return "Movies";
}

export function tmdbIdOf(item) {
  const key = item.mediaKey || item.media_key || item.id;
  const id = String(key).match(/(?:^|:)tmdb(?::(?:movie|show|tv):|-[ms]-)(\d+)$/i)?.[1] || item.tmdbId;
  return /^\d+$/.test(id) ? String(id) : "";
}

export function providerKey(item) {
  const id = tmdbIdOf(item);
  if (id) return "tmdb:" + id;
  const key = clean(item.mediaKey || item.media_key);
  return /^(book|manga|trakt):.+/.test(key) ? key : "";
}

const rating = item => Number(item.rating) > 0 && Number(item.rating) <= 5 ? Number(item.rating) : null;
const favorite = item => Boolean(item.favorite || item.is_favourite);
const inProgress = item => /progress|watching|reading/.test(clean(item.status));

export function tasteItems(items) {
  const unique = new Map();
  for (const item of items || []) {
    if (!item || !clean(item.title) || /planned|watchlist|wishlist|plan to/.test(clean(item.status))) continue;
    const key = [formatOf(item), providerKey(item) || clean(item.title) + "|" + (item.year || "")].join(":");
    const prev = unique.get(key);
    if (!prev || (rating(item) && !rating(prev))) unique.set(key, item);
  }
  return [...unique.values()];
}

// Match known provider IDs first. Fall back only to unambiguous titles in the same medium.
export function sharedPairs(a, b) {
  const pairs = [];
  const used = new Set();
  const byId = new Map();
  const titleKey = i => formatOf(i) + ":" + clean(i.title);
  const idKey = i => formatOf(i) + ":" + providerKey(i);
  for (const i of b) if (providerKey(i)) byId.set(idKey(i), i);
  for (const i of a) {
    const j = byId.get(idKey(i));
    if (j) {
      pairs.push([i, j]);
      used.add(i);
      used.add(j);
    }
  }
  function index(items) {
    const result = new Map();
    for (const i of items) {
      if (used.has(i)) continue;
      const k = titleKey(i);
      if (!result.has(k)) result.set(k, []);
      result.get(k).push(i);
    }
    return result;
  }
  const left = index(a), right = index(b);
  const compatible = (x, y) => {
    const k = providerKey(x), l = providerKey(y);
    if (k && l && k.split(":")[0] === l.split(":")[0]) return false;
    return !x.year || !y.year || +x.year === +y.year;
  };
  for (const [key, group] of left) {
    const other = right.get(key) || [];
    for (const i of group) {
      const matches = other.filter(j => compatible(i, j));
      if (matches.length === 1 && group.filter(x => compatible(x, matches[0])).length === 1) pairs.push([i, matches[0]]);
    }
  }
  return pairs;
}

const aliases = new Map([["sci fi","sci-fi"], ["scifi","sci-fi"], ["science fiction","sci-fi"],
  ["hard science fiction","hard sci-fi"], ["historical","historical drama"]]);

export function features(i) {
  const format = formatOf(i);
  const genres = [...new Set(tags(i.genres?.length ? i.genres : i.genre?.split(/[,/]/))
    .map(g => aliases.get(g) || g).filter(g => !["cinema","movies","shows","books","manga","other"].includes(g)))].sort().slice(0, 16);
  const languages = tags(i.originalLanguage || i.original_language);
  return {
    genres,
    combinations: genres.flatMap((g, n) => genres.slice(n + 1).map(h => g + "|" + h)),
    formats: [format],
    decades: +i.year >= 1800 ? [Math.floor(+i.year / 10)] : [],
    languages,
    languageGenres: languages.flatMap(l => genres.map(g => l + "|" + format + "|" + g)),
    countries: tags(i.originCountries || i.origin_country || i.originCountry),
    themes: tags(i.keywords),
    creators: tags(i.creators?.length ? i.creators : i.directors || i.authors || i.author),
  };
}

// Split each title's weight across its tags. Broad tags cannot drown out distinctive ones.
function profile(items) {
  const fields = Object.fromEntries(Object.keys(weights).map(k => [k, { mass: new Map(), total: 0, count: 0 }]));
  for (const item of items) {
    const r = rating(item);
    const w = (r ? (r / 4) ** 2 : 0.65) * (favorite(item) ? 1.6 : 1) * (inProgress(item) ? 0.55 : 1);
    for (const [key, values] of Object.entries(features(item))) {
      if (!values.length) continue;
      const field = fields[key];
      field.count++;
      // A shelf of one-star titles must not normalize into a strong preference.
      field.total += r && r <= 2 ? Math.max(0.65, w) : w;
      for (const v of values) {
        const specificity = key === "genres" && ["drama", "action", "comedy", "thriller"].includes(v) ? 0.65 : 1;
        field.mass.set(v, (field.mass.get(v) || 0) + w * specificity / values.length);
      }
    }
  }
  return fields;
}

function overlap(a, b) {
  if (!a.count || !b.count) return null;
  let common = 0;
  for (const [k, v] of a.mass) common += Math.min(v / a.total, (b.mass.get(k) || 0) / b.total);
  return common;
}

export function compareTaste(a, b) {
  if (!a.length || !b.length) return { score: null, pairs: [], evidence: null };
  const left = profile(a), right = profile(b);
  const pairs = sharedPairs(a, b);
  const signals = {};
  let indirect = 0;
  for (const [key, points] of Object.entries(weights)) {
    const similarity = overlap(left[key], right[key]);
    const support = Math.min(left[key].count, right[key].count, 5) / 5;
    if (similarity !== null) indirect += points * similarity * Math.sqrt(support);
    signals[key] = similarity === null ? null : Math.round(similarity * 100);
  }

  // Discount a consistent difference in rating scales, but never erase strong dislikes.
  const gaps = pairs.filter(([x,y]) => rating(x) && rating(y)).map(([x,y]) => rating(x) - rating(y));
  const bias = Math.max(-1, Math.min(1, gaps.reduce((s,d) => s + d, 0) / Math.max(3, gaps.length)));
  const conflict = gaps.reduce((s,d) => s + Math.min(1, Math.abs(d - bias) / 3), 0) / Math.max(1, gaps.length);
  const favPairs = pairs.filter(([x,y]) => favorite(x) || favorite(y));
  const favMismatch = favPairs.filter(([x,y]) => favorite(x) !== favorite(y)).length;
  // Watching the same titles is weaker evidence than explicitly liking them.
  const expressed = pairs.filter(([x,y]) => (rating(x) || favorite(x)) && (rating(y) || favorite(y))).length;
  const agreement = (0.8 + 0.2 * expressed / Math.max(1, pairs.length))
    * (1 - 0.85 * conflict * gaps.length / Math.max(1, pairs.length)
      - 0.15 * favMismatch / Math.max(1, favPairs.length));
  // Geometric overlap handles unequal library sizes. More co-ratings can
  // establish agreement even when the smaller archive is only a partial sample.
  const coverage = pairs.length / Math.sqrt(a.length * b.length);
  const direct = coverage + (1 - coverage) * 0.55 * gaps.length / (gaps.length + 6);
  const sample = Math.min(a.length, b.length, 5);
  const score = Math.round(indirect * (1 - direct) + (50 + 10 * sample) * direct * agreement);
  const evidence = {
    sharedTitleCount: pairs.length, sharedRatingCount: gaps.length,
    sharedFavoriteCount: favPairs.length - favMismatch,
    avgRatingDelta: gaps.length ? (gaps.reduce((s,d) => s + Math.abs(d), 0) / gaps.length).toFixed(1) + "★" : null,
    titleCounts: [a.length, b.length],
    languageCounts: [left.languages.count, right.languages.count],
    topLanguages: [left, right].map(p => [...p.languages.mass]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([lang]) => lang)),
    signals,
    confidence: sample < 5 || (!pairs.length && Math.min(left.languages.count, right.languages.count) < 3)
      ? "Limited" : gaps.length >= 5 ? "High" : "Moderate",
  };
  return { score, pairs, evidence };
}
