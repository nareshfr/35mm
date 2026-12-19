import test from "node:test";
import assert from "node:assert/strict";
import { pickSeeds, rankFusion } from "../src/utils/fusionRecommendations.js";
import { tasteItems } from "../src/utils/tasteComparison.js";

function title(id, genre, language, extra = {}) {
  return {
    title: "Title " + id, category: "Movies", tmdbId: id, genres: [genre],
    originalLanguage: language, year: 2022, status: "Completed", rating: 5, ...extra,
  };
}

const me = [title(1, "Crime", "ta"), title(2, "Animation", "ja")];
const crime = [title(3, "Crime", "ta")];
const animation = [title(4, "Animation", "ja")];
const catalog = [title(5, "Animation", "ja"), title(6, "Crime", "ta"), title(7, "Drama", "en")];

test("same viewer and catalog yield different picks for different friends", () => {
  const first = rankFusion(me, crime, catalog);
  const second = rankFusion(me, animation, catalog);
  assert.deepEqual(first.watchTogether.map(i => i.tmdbId), [6]);
  assert.deepEqual(second.watchTogether.map(i => i.tmdbId), [5]);
  assert.deepEqual(second.recommendations[0].reasons, ["Title 2", "Title 4"]);
  assert.deepEqual(first.youLoveFriendHasntSeen.map(i => i.tmdbId), [1]);
  assert.deepEqual(second.youLoveFriendHasntSeen.map(i => i.tmdbId), [2]);
  assert.equal(rankFusion(crime, me, catalog).watchTogether[0].fusionFitPct, first.watchTogether[0].fusionFitPct);
});

test("language and negative ratings matter even with identical genres", () => {
  const choices = [title(10, "Crime", "en"), title(11, "Crime", "ta")];
  const english = [title(12, "Crime", "en")];
  const both = [...crime, ...english];
  assert.equal(rankFusion(both, crime, choices).watchTogether[0].tmdbId, 11);
  assert.equal(rankFusion(both, english, choices).watchTogether[0].tmdbId, 10);
  const dislike = [title(12, "Crime", "en", {rating: 1})];
  assert.deepEqual(rankFusion(me, dislike, choices).watchTogether, []);
  assert.deepEqual(pickSeeds(dislike), []);
});

test("never recommend logged, planned, translated, duplicate, or one-sided titles", () => {
  const raw = [...me, {...catalog[1], status: "Planned"}];
  const translated = {...crime[0], title: "Another translation"};
  const fresh = title(23, "Crime", "ta");
  const response = rankFusion(tasteItems(raw), crime, [...catalog, ...me, translated, fresh, fresh], raw, crime);
  assert.deepEqual(response.recommendations.map(t => t.tmdbId), [23]);
  assert.equal(rankFusion(me, crime, []).watchTogether.length, 0);
});

test("both libraries can support a bridge across genres, and highlights follow the full ranking", () => {
  const pool = Array.from({length: 20}, (_,n) => title(100+n, "Crime", "ta", {genres:["Crime","Animation"]}));
  const {watchTogether, recommendations} = rankFusion(crime, animation, pool);
  assert.equal(recommendations.length,20);
  assert.equal(watchTogether.length,12);
  assert.deepEqual(watchTogether,recommendations.slice(0,12));
});

test("specific shared interests outrank a generic drama tag", () => {
  const a = [title(1, "Drama", "en", {genres:["Drama","Crime"]})];
  const b = [title(2, "Drama", "en", {genres:["Drama","Mystery"]})];
  const generic = title(3, "Drama", "en");
  const specific = title(4, "Mystery", "ko", {genres:["Mystery","Crime"]});
  const ranked = rankFusion(a,b,[generic,specific]);
  assert.equal(ranked.watchTogether[0].tmdbId, 4);
});

test("discovery uses both libraries, merges shared results and tolerates one failed source", async t => {
  const {discoverFusion} = await import("../src/services/fusionDiscovery.js");
  const paths = new Set();
  t.mock.method(globalThis, "fetch", async url => {
    const params = new URL(url, "https://app.test").searchParams;
    const path = params.get("path");
    paths.add(path);
    if (path.startsWith("/discover")) return new Response(null, {status:503});
    return Response.json({results: [
      {id: 111, title: "Crossover", release_date:"2017-03-02", genre_ids:[80,16]},
      {id: 112, title: "Unreleased", release_date:"2999-03-02", genre_ids:[80]},
    ]});
  });
  const result = await discoverFusion(crime, animation);
  assert.ok(paths.has("/movie/3/recommendations"));
  assert.ok(paths.has("/movie/4/recommendations"));
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].relatedTo.length,2);
  assert.equal(result.unavailable,false);
});

test("an offline catalog does not insert canned titles", async t => {
  const {discoverFusion} = await import("../src/services/fusionDiscovery.js");
  t.mock.method(globalThis,"fetch",async () => { throw new Error("Offline"); });
  const result = await discoverFusion([title(91,"Fantasy","ko")], [title(92,"Crime","ja")]);
  assert.equal(result.unavailable,true);
  assert.deepEqual(result.items,[]);
});

test("near-ties showcase more than one shared interest without changing the fit", () => {
  const pool = [
    title(31, "Crime", "ta", { voteCount: 900 }),
    title(32, "Crime", "ta", { voteCount: 800 }),
    title(33, "Animation", "ja", { voteCount: 100 }),
  ];
  const {watchTogether} = rankFusion(me, me, pool);
  assert.deepEqual(watchTogether.map(i => i.tmdbId), [31,33,32]);
  assert.equal(watchTogether[0].fusionFitPct,watchTogether[2].fusionFitPct);
});
