import { features, formatOf, providerKey, tmdbIdOf } from "./tasteComparison.js";

export const isScreenTitle = item => ["Movies", "Shows"].includes(formatOf(item));
const titleKey = item => formatOf(item) + ":" + String(item.title || "").trim().toLowerCase().replace(/\s+/g, " ");
export const mediaIdentity = item => providerKey(item)
  ? formatOf(item) + ":" + providerKey(item)
  : titleKey(item) + ":" + (item.year || "");

// Check both provider IDs (translated titles) and title/year (older imports).
function indexTitles(items) {
  const ids = new Set();
  const years = new Map();
  function add(item) {
    if (providerKey(item)) ids.add(mediaIdentity(item));
    const key = titleKey(item);
    if (!years.has(key)) years.set(key, new Set());
    years.get(key).add(String(item.year || ""));
  }
  items.forEach(add);
  return {
    add,
    has(item) {
      const matches = years.get(titleKey(item));
      return ids.has(mediaIdentity(item)) || (matches && (!item.year || matches.has("") || matches.has(String(item.year))));
    },
  };
}

export function preference(item) {
  const r = Number(item.rating);
  if (r > 0 && r <= 2.5) return 0;
  const interest = item.favorite ? 1 : r > 0 ? Math.min(1, r / 5) : 0.65;
  return interest * (/watching|reading|progress/i.test(item.status) ? 0.8 : 1);
}

export function pickSeeds(items) {
  const liked = items.filter(i => isScreenTitle(i) && preference(i) && tmdbIdOf(i))
    .sort((a,b) => preference(b) - preference(a) || Number(!!b.favorite) - Number(!!a.favorite)
      || mediaIdentity(a).localeCompare(mediaIdentity(b)));
  const first = liked[0];
  if (!first) return [];
  const second = liked.slice(1).find(i => preference(i) >= preference(first) * 0.7 &&
    (formatOf(i) !== formatOf(first) || i.originalLanguage !== first.originalLanguage ||
      i.genres?.[0] !== first.genres?.[0]));
  return [first, second || liked[1]].filter(Boolean);
}

function attributes(item) {
  const f = features(item);
  // TMDB uses umbrella TV categories that differ from movie genres.
  const genres = new Set(f.genres.flatMap(g => g === "anime" ? ["animation", "anime"] : g.split(" & ")));
  return { ...f, genres: [...genres] };
}

// A standalone Drama tag describes very little. Specific overlaps and
// recommendations tied to an actual favorite should outrank it.
const broadGenres = new Map([["drama", 0.32], ["comedy", 0.58], ["action", 0.63], ["thriller", 0.75]]);

function similarity(a, b, field) {
  const x = a[field], y = b[field];
  if (!x.length || !y.length) return 0;
  let matched = 0;
  for (const v of x) {
    if (y.includes(v)) matched += field === "genres" ? broadGenres.get(v) ?? 1 : 1;
  }
  return matched / Math.sqrt(x.length * y.length);
}

// Fit a candidate to several titles from each library. Format, release date
// and language can reinforce a match but cannot establish one on their own.
function buildScorer(items) {
  const examples = items.map(item => ({ item, tags: attributes(item), weight: preference(item), id: mediaIdentity(item) }));
  return (candidate, tags) => {
    const best = [];
    let dislike = 0;
    for (const { item, tags: ref, weight, id } of examples) {
      const genres = similarity(tags, ref, "genres");
      const themes = similarity(tags, ref, "themes");
      const creators = similarity(tags, ref, "creators");
      const related = candidate.relatedTo?.includes(id);
      if (!(genres || themes || creators || related)) continue;
      const context = 0.14 * similarity(tags, ref, "languages")
        + 0.06 * similarity(tags, ref, "countries") + 0.06 * similarity(tags, ref, "decades")
        + 0.08 * similarity(tags, ref, "formats");
      const strength = Math.min(1, (genres + themes + creators) * 2);
      const content = 0.46 * genres + 0.12 * themes + 0.08 * creators + context * strength;
      if (!weight) {
        dislike = Math.max(dislike, content);
        continue;
      }
      const score = weight * (related ? content + (1 - content) * 0.48 : content);
      if (best.length === 3 && score <= best[2].score) continue;
      best.push({ score, title: item.title });
      best.sort((a, b) => b.score - a.score);
      if (best.length > 3) best.pop();
    }
    if (!best.length) return { score: 0 };
    const mean = best.reduce((sum, hit) => sum + hit.score, 0) / best.length;
    return { score: Math.max(0, 0.7 * best[0].score + 0.3 * mean - 0.28 * dislike), title: best[0].title };
  };
}

function transferPicks(items, recipient, seen, ratingField) {
  return items.filter(i => !seen.has(i) && preference(i) && (i.favorite || i.rating >= 4))
    .map(item => {
      const fit = recipient(item, attributes(item)).score;
      return { ...item, [ratingField]: Number(item.rating) || null, recipientFit: fit };
    })
    .filter(item => item.recipientFit > 0)
    .sort((a,b) => (b.recipientFit - a.recipientFit) + 0.3 * (preference(b) - preference(a)))
    .slice(0, 12);
}

// Keep the top pick. For close alternatives, favor a different connection
// over repeating the same two source titles or the same genre mix.
function variedRanking(ranked) {
  const counts = new Map();
  const pool = ranked.map(item => ({
    item,
    anchors: JSON.stringify(item.reasons),
    genres: JSON.stringify([formatOf(item), ...attributes(item).genres.sort()]),
  }));
  const result = [];
  while (pool.length && result.length < 12) {
    let best = 0;
    let bestValue = -Infinity;
    for (const [i, { item, anchors, genres }] of pool.entries()) {
      const penalty = 0.035 * (counts.get(anchors) || 0) + 0.025 * (counts.get(genres) || 0);
      const value = item.score - Math.min(0.12, penalty);
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    }
    const [choice] = pool.splice(best, 1);
    for (const key of [choice.anchors, choice.genres]) counts.set(key, (counts.get(key) || 0) + 1);
    result.push(choice.item);
  }
  return result.concat(pool.slice(0, 36 - result.length).map(entry => entry.item));
}

export function rankFusion(mine, theirs, catalog, rawMine = mine, rawTheirs = theirs) {
  const a = buildScorer(mine), b = buildScorer(theirs);
  const seen = indexTitles([...rawMine, ...rawTheirs]);
  const ranked = [];
  for (const item of catalog) {
    if (!item.title || !isScreenTitle(item) || seen.has(item) || item.adult) continue;
    seen.add(item);
    const tags = attributes(item);
    const left = a(item, tags), right = b(item, tags);
    if (!left.score || !right.score) continue;
    // Harmonic mean favors a balanced choice over a hit for only one person.
    const score = 2 * left.score * right.score / (left.score + right.score);
    const fusionFitPct = Math.round(score * 100);
    if (!fusionFitPct) continue;
    ranked.push({ ...item, fusionFitPct, reasons: [left.title, right.title], score });
  }
  ranked.sort((x,y) => y.score - x.score || (y.voteCount || 0) - (x.voteCount || 0)
    || mediaIdentity(x).localeCompare(mediaIdentity(y)));
  const recommendations = variedRanking(ranked);
  return {
    watchTogether: recommendations.slice(0, 12),
    recommendations,
    stealFromFriend: transferPicks(theirs, a, indexTitles(rawMine), "friendRating"),
    youLoveFriendHasntSeen: transferPicks(mine, b, indexTitles(rawTheirs), "userRating"),
  };
}
