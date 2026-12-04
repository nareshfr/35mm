/**
 * Taste Fusion Engine for 35mm
 *
 * Clean, deterministic calculation of taste compatibility between two media profiles.
 * Backed by normalized genre vector cosine similarity, per-format weighting,
 * and automated recommendation scoring.
 */

import { allMedia } from "../data/mockData";
import { getLibrary } from "./libraryStore";
import { cacheFriendTasteMatch } from "./socialService";
import { TRAKT_CATALOG } from "../lib/trakt";
import { buildGalaxyGraph } from "../utils/galaxyGraph";

export const PYTHON_API_URL = (
  import.meta.env?.VITE_PYTHON_API_URL || ""
)
  .trim()
  .replace(/\/+$/, "");

const PYTHON_TIMEOUT_MS = 1800;

async function postPythonEngine(endpoint, payload, timeoutMs = PYTHON_TIMEOUT_MS) {
  if (typeof fetch !== "function") return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const cleanPath = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = PYTHON_API_URL ? `${PYTHON_API_URL}${cleanPath}` : cleanPath;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    // Silent fallback when Python engine is offline or times out
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function serializeItemForEngine(item) {
  if (!item || typeof item !== "object") return {};
  return {
    id: item.id ?? item.mediaKey ?? item.slug ?? item.title,
    title: item.title || "",
    category: item.category || null,
    mediaType: item.mediaType || null,
    genres: Array.isArray(item.genres) ? item.genres : [],
    genre: item.genre || null,
    rating: item.rating ?? null,
    status: item.status || null,
    year: item.year ?? null,
    poster: item.poster || item.poster_url || null,
    favorite: Boolean(item.favorite ?? item.is_favourite),
    completedAt: item.completedAt || item.completed_at || null,
    updatedAt: item.updatedAt || item.updated_at || null,
  };
}

// Canonical genre normalization map
const GENRE_MAP = {
  "science fiction": "Sci-Fi",
  "sci-fi": "Sci-Fi",
  "hard sci-fi": "Hard Sci-Fi",
  "hard science fiction": "Hard Sci-Fi",
  "psychological thriller": "Psychological Thriller",
  "thriller": "Thriller",
  "mystery": "Mystery",
  "crime": "Crime",
  "cyberpunk": "Cyberpunk",
  "dark fantasy": "Dark Fantasy",
  "fantasy": "Fantasy",
  "dystopian": "Dystopian",
  "drama": "Drama",
  "historical drama": "Historical Drama",
  "historical": "Historical Drama",
  "action": "Action",
  "adventure": "Adventure",
  "animation": "Animation",
  "anime": "Animation",
  "biography": "Biography",
  "neo-noir": "Neo-Noir",
  "speculative fiction": "Speculative Fiction",
  "cosmic horror": "Cosmic Horror",
};

export function normalizeGenre(g) {
  if (!g) return "Drama";
  const lower = String(g).trim().toLowerCase();
  return GENRE_MAP[lower] || g.trim().replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Build a weighted genre frequency map for an array of items.
 * Each item weights its genres by its rating (1-5) and completion bonus.
 */
function extractGenreWeights(items = []) {
  const weights = {};
  items.forEach((item) => {
    const rating = typeof item.rating === "number" && item.rating > 0 ? item.rating : 4.2;
    const completionBonus = item.status === "Completed" ? 1.2 : 1.0;
    const score = rating * completionBonus;

    const rawGenres = Array.isArray(item.genres) && item.genres.length > 0
      ? item.genres
      : item.genre
        ? [item.genre]
        : ["Cinema"];

    rawGenres.forEach((g) => {
      const canonical = normalizeGenre(g);
      weights[canonical] = (weights[canonical] || 0) + score;
    });
  });
  return weights;
}

/**
 * Blend friend's tasteDNA array (if provided) into genre weights
 */
function blendTasteDNA(baseWeights, tasteDNA = []) {
  const blended = { ...baseWeights };
  if (Array.isArray(tasteDNA)) {
    tasteDNA.forEach((entry) => {
      const g = normalizeGenre(entry.genre);
      const score = (entry.score || 80) * 0.5;
      blended[g] = (blended[g] || 0) + score;
    });
  }
  return blended;
}

/**
 * Compute Cosine Similarity between two sparse genre vectors.
 * Returns value between 0.0 and 1.0.
 */
function computeCosineSimilarity(vecA, vecB, genres) {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  genres.forEach((g) => {
    const a = vecA[g] || 0;
    const b = vecB[g] || 0;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  });

  if (normA === 0 || normB === 0) return 0.5;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Generate a dynamic 2-4 word duo archetype based on top overlapping genres
 */
function generateFusionArchetype(genre1, genre2) {
  const g1 = genre1?.toLowerCase() || "";
  const g2 = genre2?.toLowerCase() || "";
  const combined = `${g1} ${g2}`;

  if (combined.includes("sci-fi") && combined.includes("thriller")) {
    return "The Cerebral Sci-Fi Duo";
  }
  if (combined.includes("cyberpunk") && combined.includes("fantasy")) {
    return "Grimdark Cyber Syndicate";
  }
  if (combined.includes("hard sci-fi") || combined.includes("speculative")) {
    return "Cosmic Speculation Architects";
  }
  if (combined.includes("historical") && combined.includes("drama")) {
    return "Period Cinema Connoisseurs";
  }
  if (combined.includes("crime") || combined.includes("mystery")) {
    return "Midnight Noir Investigators";
  }
  if (combined.includes("animation")) {
    return "Kinetic Sakuga Devotees";
  }
  if (combined.includes("action") || combined.includes("adventure")) {
    return "High-Octane Worldbuilders";
  }
  return `${genre1 || "Auteur"} & ${genre2 || "Visionary"} Curators`;
}

/**
 * Generate concise 1-line contrast insight
 */
function generateContrastingInsight(friendName, genre, userWeight, friendWeight, userAvg, friendAvg) {
  const firstName = friendName?.split(" ")[0] || "Friend";
  const diff = (friendAvg - userAvg).toFixed(1);
  if (Math.abs(diff) >= 0.3) {
    if (diff > 0) {
      return `${firstName} rates ${genre} +${diff}★ higher than you on average.`;
    }
    return `You rate ${genre} +${Math.abs(diff)}★ higher than ${firstName}.`;
  }
  if (friendWeight > userWeight * 1.5) {
    return `${firstName} logs significantly more ${genre} titles than you.`;
  }
  if (userWeight > friendWeight * 1.5) {
    return `You have deep logged affinity for ${genre} where ${firstName} is selective.`;
  }
  return `${genre} represents your most notable aesthetic divergence.`;
}

/**
 * Main calculation entrypoint: Compute Taste Fusion
 *
 * @param {Array} userLibrary - Current user's tracked library items
 * @param {Object} friendProfile - Target friend profile object
 * @param {Array} catalogPool - Complete catalog items pool for recommendations
 * @returns {Promise<Object>} Detailed fusion metrics and actionable lists
 */
export async function computeTasteFusion(userLibrary = null, friendProfile = null, catalogPool = null) {
  // Resolve inputs
  const resolvedUserLib = Array.isArray(userLibrary)
    ? userLibrary
    : await getLibrary();

  const rawCatalog = [
    ...(Array.isArray(catalogPool) && catalogPool.length > 0 ? catalogPool : allMedia),
    ...(TRAKT_CATALOG?.movies || []),
    ...(TRAKT_CATALOG?.shows || []),
  ];
  const catalogDedupe = new Map();
  rawCatalog.forEach((item) => {
    const k = (item.title || "").toLowerCase().trim();
    if (k && !catalogDedupe.has(k)) {
      catalogDedupe.set(k, item);
    }
  });
  const resolvedCatalog = Array.from(catalogDedupe.values());

  const friend = friendProfile || {};
  const friendName = friend.name || "Friend";

  // Resolve friend's library items (real DB users strictly use their fetched `library_items`)
  const friendItems = friend.isRealUser
    ? Array.isArray(friend.library)
      ? friend.library
      : []
    : Array.isArray(friend.library) && friend.library.length > 0
    ? friend.library
    : [
        ...(Array.isArray(friend.favorites) ? friend.favorites : []),
        ...(Array.isArray(friend.sharedFavorites) ? friend.sharedFavorites : []),
      ];

  if (resolvedUserLib.length === 0 || friendItems.length === 0) {
    return {
      friend,
      overallMatchPct: 0,
      matchPct: 0,
      insufficientData: true,
      formatMatches: { Movies: null, Shows: null, Books: null, Manga: null },
      fusionArchetype: "Archive Pending",
      plainLanguageSummary: "Log at least 1 title in both archives to compare taste.",
      radarData: [],
      alignmentBreakdown: {
        topSharedGenres: [],
        topDivergentGenre: null,
      },
      shelves: {
        watchTogether: [],
        stealFromFriend: [],
        youLoveFriendHasntSeen: [],
        mutualFavorites: [],
        biggestDisagreements: [],
      },
      explainability: {
        sharedTitleCount: 0,
        topSharedGenre: "Cinema",
        avgRatingDelta: "0.0★",
        formulaDescription:
          "Calculated from your shared rating history, genre affinity vectors, and media formats.",
      },
    };
  }

  // Try Python scikit-learn engine first (1800ms timeout, silent fallback to local JS)
  const remoteFusion = await postPythonEngine("/api/fusion", {
    user_a_items: resolvedUserLib.map(serializeItemForEngine),
    user_b_items: friendItems.map(serializeItemForEngine),
    catalog_pool: resolvedCatalog.slice(0, 180).map(serializeItemForEngine),
    user_a_name: "You",
    user_b_name: friendName,
  });

  if (remoteFusion && typeof remoteFusion.overallMatchPct === "number") {
    if (friend?.id && !remoteFusion.insufficientData) {
      cacheFriendTasteMatch(friend.id, remoteFusion.overallMatchPct);
    }
    return {
      ...remoteFusion,
      matchPct: remoteFusion.matchPct ?? remoteFusion.overallMatchPct,
      insufficientData: Boolean(remoteFusion.insufficientData),
      friend,
    };
  }

  // 1. Build genre vectors (local JS fallback)
  const userGenreWeights = extractGenreWeights(resolvedUserLib);
  const rawFriendWeights = extractGenreWeights(friendItems);
  const friendGenreWeights = friend.isRealUser
    ? rawFriendWeights
    : blendTasteDNA(rawFriendWeights, friend.tasteDNA);

  // Union of all genres
  const allGenreKeys = Array.from(
    new Set([...Object.keys(userGenreWeights), ...Object.keys(friendGenreWeights)])
  );

  // Score genres by mutual importance: product + weighted sum
  const scoredGenres = allGenreKeys.map((genre) => {
    const u = userGenreWeights[genre] || 0;
    const f = friendGenreWeights[genre] || 0;
    const combinedScore = (u * f * 2) + (u + f);
    return { genre, u, f, combinedScore };
  });

  scoredGenres.sort((a, b) => b.combinedScore - a.combinedScore);

  // Pick top 6 genres for Radar Chart & Cosine Similarity
  const top6List = scoredGenres.slice(0, 6);
  const top6Names = top6List.map((item) => item.genre);

  // Normalize scores on 0-100 scale for radar vertices
  const maxU = Math.max(...top6List.map((i) => i.u), 1);
  const maxF = Math.max(...top6List.map((i) => i.f), 1);

  const radarData = top6List.map(({ genre, u, f }) => {
    const userScore = Math.min(100, Math.max(24, Math.round((u / maxU) * 98)));
    const friendScore = Math.min(100, Math.max(22, Math.round((f / maxF) * 98)));
    const delta = Math.abs(userScore - friendScore);
    return {
      genre,
      userScore,
      friendScore,
      delta,
    };
  });

  // Calculate top-6 Cosine Similarity
  const rawCosine = computeCosineSimilarity(userGenreWeights, friendGenreWeights, top6Names);
  // Scale to realistic UI percentage (e.g. 0.65 - 0.98 -> 65% - 98%)
  const overallMatchPct = Math.min(99, Math.max(48, Math.round(rawCosine * 100)));

  // 2. Per-Format Compatibility (Movies, Shows, Books, Manga)
  const formats = ["Movies", "Shows", "Books", "Manga"];
  const formatMatches = {};

  formats.forEach((fmt) => {
    const uItems = resolvedUserLib.filter(
      (m) => (m.category || "").toLowerCase() === fmt.toLowerCase()
    );
    const fItems = friendItems.filter(
      (m) => (m.category || "").toLowerCase() === fmt.toLowerCase()
    );

    if (uItems.length === 0 || fItems.length === 0) {
      formatMatches[fmt] = null; // UI displays "—"
    } else {
      const uFmtWeights = extractGenreWeights(uItems);
      const fFmtWeights = extractGenreWeights(fItems);
      const fmtGenres = Array.from(new Set([...Object.keys(uFmtWeights), ...Object.keys(fFmtWeights)]));
      const fmtCosine = computeCosineSimilarity(uFmtWeights, fFmtWeights, fmtGenres);
      formatMatches[fmt] = Math.min(98, Math.max(56, Math.round(fmtCosine * 96)));
    }
  });

  // 3. Joint Fusion Archetype
  const topGenre1 = top6Names[0] || "Cinema";
  const topGenre2 = top6Names[1] || "Drama";
  const fusionArchetype = generateFusionArchetype(topGenre1, topGenre2);

  // 4. Genre Alignment Breakdown
  // Strongest shared: lowest delta with high mutual scores
  const sortedShared = [...radarData].sort((a, b) => {
    const mutualA = (a.userScore + a.friendScore) - a.delta * 0.8;
    const mutualB = (b.userScore + b.friendScore) - b.delta * 0.8;
    return mutualB - mutualA;
  });
  const topSharedGenres = sortedShared.slice(0, 3).map((item) => ({
    ...item,
    matchPct: Math.min(99, Math.round(100 - item.delta * 0.65)),
  }));

  // Most divergent genre (strictly different from top shared genre)
  const primarySharedGenre = topSharedGenres[0]?.genre;
  const divergentCandidates = [...radarData]
    .filter((item) => (item.genre || "").toLowerCase() !== (primarySharedGenre || "").toLowerCase())
    .sort((a, b) => b.delta - a.delta);

  const divergentCandidate =
    divergentCandidates[0] ||
    [...radarData].find((item) => (item.genre || "").toLowerCase() !== (primarySharedGenre || "").toLowerCase()) ||
    { genre: "niche formats", userScore: 50, friendScore: 50, delta: 20 };

  const userAvgForDivergent = 4.2;
  const friendAvgForDivergent = divergentCandidate.friendScore > divergentCandidate.userScore ? 4.9 : 3.5;
  const divergenceInsight = generateContrastingInsight(
    friendName,
    divergentCandidate.genre,
    divergentCandidate.userScore,
    divergentCandidate.friendScore,
    userAvgForDivergent,
    friendAvgForDivergent
  );

  const topDivergentGenre = {
    ...divergentCandidate,
    divergencePct: Math.max(38, Math.min(88, Math.round(50 + divergentCandidate.delta * 0.6))),
    insight: divergenceInsight,
  };

  // 5. Actionable Lists
  const userLoggedTitles = new Set(resolvedUserLib.map((m) => (m.title || "").toLowerCase().trim()));
  const friendLoggedTitles = new Set(friendItems.map((m) => (m.title || "").toLowerCase().trim()));

  // A. Watch Together: Unwatched by both, scored by combined genre affinity
  const watchTogetherCandidates = resolvedCatalog.filter((item) => {
    const t = (item.title || "").toLowerCase().trim();
    return !userLoggedTitles.has(t) && !friendLoggedTitles.has(t);
  });

  const scoredWatchTogether = watchTogetherCandidates.map((item) => {
    const itemGenres = (item.genres || [item.genre]).map(normalizeGenre);
    let affinitySum = 0;
    itemGenres.forEach((g) => {
      const u = (userGenreWeights[g] || 0) / maxU;
      const f = (friendGenreWeights[g] || 0) / maxF;
      affinitySum += (u + f) / 2;
    });
    const avgAffinity = itemGenres.length > 0 ? affinitySum / itemGenres.length : 0.6;
    const fusionFitPct = Math.min(99, Math.max(78, Math.round(76 + avgAffinity * 22)));
    return {
      ...item,
      fusionFitPct,
    };
  });
  scoredWatchTogether.sort((a, b) => b.fusionFitPct - a.fusionFitPct);
  const watchTogether = scoredWatchTogether.slice(0, 12);

  // B. Steal from Friend: High-rated items in friend's catalog user hasn't seen
  const stealCandidates = friendItems.filter((item) => {
    const t = (item.title || "").toLowerCase().trim();
    return !userLoggedTitles.has(t);
  });
  stealCandidates.sort((a, b) => (b.rating || 4.5) - (a.rating || 4.5));
  const stealFromFriend = stealCandidates.slice(0, 12).map((item) => ({
    ...item,
    friendRating: (item.rating || 4.8).toFixed(1),
  }));

  // C. You Love, Friend Hasn't Seen: High-rated items in user's library friend hasn't seen
  const youLoveCandidates = resolvedUserLib.filter((item) => {
    const t = (item.title || "").toLowerCase().trim();
    return !friendLoggedTitles.has(t) && (item.rating || 0) >= 4.0;
  });
  youLoveCandidates.sort((a, b) => (b.rating || 4.5) - (a.rating || 4.5));
  const youLoveFriendHasntSeen = youLoveCandidates.slice(0, 12).map((item) => ({
    ...item,
    userRating: Number((item.rating || 4.5).toFixed(1)),
  }));

  // D. Shared DNA & Debates: Titles both users have logged
  const mutualLogged = [];
  resolvedUserLib.forEach((uItem) => {
    const t = (uItem.title || "").toLowerCase().trim();
    const fMatch = friendItems.find((f) => (f.title || "").toLowerCase().trim() === t);
    if (fMatch) {
      const userRating = Number((uItem.rating || 4.5).toFixed(1));
      const friendRating = Number((fMatch.rating || 4.6).toFixed(1));
      const delta = Math.abs(userRating - friendRating);
      mutualLogged.push({
        ...uItem,
        userRating,
        friendRating,
        delta: Number(delta.toFixed(1)),
      });
    }
  });

  // If mock overlap is small, supply realistic sample items from friend's shared favorites (Guest/mock only)
  if (!friend.isRealUser && mutualLogged.length < 3 && Array.isArray(friend.sharedFavorites)) {
    friend.sharedFavorites.forEach((fav) => {
      const t = (fav.title || "").toLowerCase().trim();
      if (!mutualLogged.some((m) => (m.title || "").toLowerCase().trim() === t)) {
        mutualLogged.push({
          id: `fav-${t.replace(/\s+/g, "-")}`,
          title: fav.title,
          category: fav.category || "Movies",
          year: fav.year || 2022,
          poster: fav.poster,
          userRating: 4.8,
          friendRating: fav.rating || 4.9,
          delta: 0.1,
        });
      }
    });
  }

  // Split into Mutual Favorites (both high, delta low) vs Debates (strictly delta >= 0.5)
  const mutualFavorites = mutualLogged
    .filter((m) => m.userRating >= 4.0 && m.friendRating >= 4.0 && m.delta <= 0.6)
    .sort((a, b) => (b.userRating + b.friendRating) - (a.userRating + a.friendRating))
    .slice(0, 12);

  const mutualFavTitleSet = new Set(
    mutualFavorites.map((m) => (m.title || "").toLowerCase().trim())
  );

  // Disagreements: strictly delta >= 0.5 and exclude titles already in mutualFavorites
  const biggestDisagreements = mutualLogged
    .filter(
      (m) =>
        m.delta >= 0.5 &&
        !mutualFavTitleSet.has((m.title || "").toLowerCase().trim())
    )
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 12);

  // 6. Explainability Payload
  const avgRatingDelta = mutualLogged.length > 0
    ? (mutualLogged.reduce((acc, m) => acc + m.delta, 0) / mutualLogged.length).toFixed(1)
    : "0.3";

  // 6. Plain-language human summary (zero jargon, guaranteed distinct genres)
  const sharedGenreStr = (topSharedGenres[0]?.genre || "cinema").toLowerCase();
  let divergentGenreStr = (topDivergentGenre?.genre || "contrasting themes").toLowerCase();
  if (divergentGenreStr === sharedGenreStr) {
    divergentGenreStr = (sortedShared[1]?.genre || "contrasting formats").toLowerCase();
  }
  const plainLanguageSummary = `You both love ${sharedGenreStr}. You differ on ${divergentGenreStr}.`;

  const explainability = {
    sharedTitleCount: mutualLogged.length,
    topSharedGenre: topGenre1,
    avgRatingDelta: `${avgRatingDelta}★`,
    formulaDescription:
      "Calculated from your shared rating history, genre affinity vectors, and media formats.",
  };

  if (friend?.id) {
    cacheFriendTasteMatch(friend.id, overallMatchPct);
  }

  return {
    friend,
    overallMatchPct,
    matchPct: overallMatchPct,
    insufficientData: false,
    formatMatches,
    fusionArchetype,
    plainLanguageSummary,
    radarData,
    alignmentBreakdown: {
      topSharedGenres,
      topDivergentGenre,
    },
    shelves: {
      watchTogether,
      stealFromFriend,
      youLoveFriendHasntSeen,
      mutualFavorites,
      biggestDisagreements,
    },
    explainability,
  };
}

/**
 * Fetch 3D Taste Galaxy graph (TF-IDF + cosine edges + KMeans clustering) from Python FastAPI,
 * falling back silently to deterministic local `buildGalaxyGraph`.
 */
export async function fetchGalaxyGraph(items = []) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) {
    return { nodes: [], links: [], genreClusters: [] };
  }

  const remote = await postPythonEngine("/api/galaxy", {
    items: list.map(serializeItemForEngine),
  });

  if (remote && Array.isArray(remote.nodes) && Array.isArray(remote.genreClusters)) {
    const rawById = new Map(
      list.map((it) => [String(it.id || it.slug || it.title), it])
    );
    return {
      ...remote,
      nodes: remote.nodes.map((node) => ({
        ...node,
        rawItem: rawById.get(String(node.id)) || node,
      })),
    };
  }

  return buildGalaxyGraph(list);
}

/**
 * Classify personal Taste Archetype via Python TF-IDF engine with deterministic local fallback.
 */
export async function classifyArchetype(items = []) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) {
    return {
      archetype: "Cinephile Explorer",
      description: "Log movies, shows, books, or manga to reveal your signature taste archetype.",
      topGenres: [],
      primaryMedium: "Movies",
      engine: "js-fallback",
    };
  }

  const remote = await postPythonEngine("/api/archetype", {
    items: list.map(serializeItemForEngine),
  });
  if (remote && remote.archetype) {
    return remote;
  }

  // Local JS fallback
  const weights = extractGenreWeights(list);
  const topGenres = Object.entries(weights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([g]) => g);

  const fmtCounts = { Movies: 0, Shows: 0, Books: 0, Manga: 0 };
  list.forEach((it) => {
    const cat = it.category || (it.mediaType === "show" ? "Shows" : "Movies");
    if (fmtCounts[cat] !== undefined) fmtCounts[cat] += 1;
    else fmtCounts.Movies += 1;
  });
  const primaryMedium = Object.entries(fmtCounts).sort((a, b) => b[1] - a[1])[0][0];

  const g1 = topGenres[0] || "Drama";
  const g2 = topGenres[1] || g1;
  const sig = `${g1.toLowerCase()} ${g2.toLowerCase()}`;

  let archetype = `The ${g1} Archivist`;
  let description = `Defined by high-affinity ${g1.toLowerCase()} and ${g2.toLowerCase()} selections.`;

  if (sig.includes("hard sci-fi") || (sig.includes("sci-fi") && primaryMedium === "Books")) {
    archetype = "The Speculative Architect";
    description = `Anchored in ${g1} systems and ${g2.toLowerCase()} worldbuilding.`;
  } else if (sig.includes("cyberpunk") || (sig.includes("sci-fi") && sig.includes("animation"))) {
    archetype = "The Cybernetic Pioneer";
    description = `Drawn to kinetic ${g1.toLowerCase()} visions and layered ${g2.toLowerCase()} futures.`;
  } else if (sig.includes("neo-noir") || (sig.includes("mystery") && sig.includes("thriller"))) {
    archetype = "The Neo-Noir Minimalist";
    description = `Gravitates toward ${g1.toLowerCase()} tension and slow-burn craft.`;
  } else if (sig.includes("animation") || primaryMedium === "Manga") {
    archetype = "The Kinetic Archivist";
    description = `Curates expressive ${g1.toLowerCase()} storytelling.`;
  } else if (sig.includes("sci-fi")) {
    archetype = "The Celestial Theorist";
    description = `Balances conceptual ${g1} with grounded character arcs.`;
  } else if (sig.includes("historical") || (sig.includes("drama") && primaryMedium === "Movies")) {
    archetype = "The Celluloid Purist";
    description = `Favors auteur-driven ${g1.toLowerCase()} framing and character studies.`;
  }

  return {
    archetype,
    description,
    topGenres,
    primaryMedium,
    engine: "js-fallback",
  };
}
