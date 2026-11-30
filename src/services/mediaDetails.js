/**
 * Media Details Service for 35mm
 *
 * Enriches media titles with extended metadata:
 * - Backdrop, poster, synopsis, trailer (YouTube ID/embed)
 * - Cast, director, creator, author
 * - Runtime, total episodes/seasons/chapters/pages
 * - Current user tracking state (status, rating, progress, note, favorite) from libraryStore
 *
 * Backend-ready: TODO: Replace with REST GET /api/media/:type/:id
 */

import { getLibraryItem } from "./libraryStore";
import { allMedia, featuredHighlight } from "../data/mockData";
import { POSTER_MAP } from "../lib/trakt";
import { isInvalidPoster, resolveMediaPoster } from "./posterHydration";
import { API_BASE_URL, TMDB_API_KEY, buildTmdbUrl, getAuthHeaders } from "./apiConfig";
import { searchBooks, searchMangaJikan } from "./mediaSearch";

const readingMetaCache = new Map();

function formatMangaRuntime(volumes, chapters) {
  const v = Number(volumes) || 0;
  const c = Number(chapters) || 0;
  if (v > 0 && c > 0) return `${v} volumes · ${c} chapters`;
  if (c > 0) return `${c} chapters`;
  if (v > 0) return `${v} volumes`;
  return "Manga Series";
}

async function resolveReadingMetadata(candidate, category) {
  const title = (candidate?.title || "").trim();
  if (!title) return null;
  const cacheKey = `${category}:${candidate?.mediaKey || title.toLowerCase()}`;
  if (readingMetaCache.has(cacheKey)) {
    return readingMetaCache.get(cacheKey);
  }

  try {
    const results =
      category === "Books"
        ? await searchBooks(title, 3)
        : await searchMangaJikan(title, 3);
    const lowerTitle = title.toLowerCase();
    const match =
      results.find((r) => r.title?.toLowerCase() === lowerTitle) ||
      results.find((r) => r.title?.toLowerCase().includes(lowerTitle)) ||
      results[0] ||
      null;
    if (match) {
      readingMetaCache.set(cacheKey, match);
    }
    return match;
  } catch {
    return null;
  }
}

/**
 * Event name for globally triggering the Media Detail Drawer.
 */
export const OPEN_MEDIA_EVENT = "35mm:open-media";

/**
 * Dispatches a global event to open the Media Detail Drawer from any component.
 */
export function openMediaDetail(media) {
  if (typeof window !== "undefined" && media) {
    window.dispatchEvent(new CustomEvent(OPEN_MEDIA_EVENT, { detail: media }));
  }
}

/**
 * Enriched Mock Metadata Catalog for offline / demo excellence
 */
const ENRICHED_CATALOG = {
  // Movies
  "dune: part two": {
    tmdbId: 693134,
    trailerId: "Way9Dexny3w",
    runtime: "2h 46m",
    directors: ["Denis Villeneuve"],
    cast: [
      { name: "Timothée Chalamet", role: "Paul Atreides" },
      { name: "Zendaya", role: "Chani" },
      { name: "Rebecca Ferguson", role: "Lady Jessica" },
      { name: "Javier Bardem", role: "Stilgar" },
      { name: "Austin Butler", role: "Feyd-Rautha" },
      { name: "Florence Pugh", role: "Princess Irulan" },
      { name: "Dave Bautista", role: "Glossu Rabban" },
      { name: "Christopher Walken", role: "Emperor Shaddam IV" },
    ],
    synopsis: "Follow the mythic journey of Paul Atreides as he unites with Chani and the Fremen while on a warpath of revenge against the conspirators who destroyed his family. Facing a choice between the love of his life and the fate of the known universe, he endeavors to prevent a terrible future only he can foresee.",
  },
  "interstellar": {
    tmdbId: 157336,
    trailerId: "zSWdZVtXT7E",
    runtime: "2h 49m",
    directors: ["Christopher Nolan"],
    cast: [
      { name: "Matthew McConaughey", role: "Cooper" },
      { name: "Anne Hathaway", role: "Brand" },
      { name: "Jessica Chastain", role: "Murph" },
      { name: "Michael Caine", role: "Professor Brand" },
      { name: "Mackenzie Foy", role: "Young Murph" },
      { name: "John Lithgow", role: "Donald" },
      { name: "David Gyasi", role: "Romilly" },
      { name: "Wes Bentley", role: "Doyle" },
    ],
    synopsis: "A team of explorers travel through a newly discovered wormhole in space to surpass the limitations on human space travel and conquer the vast distances involved in an interstellar voyage to save humanity.",
  },
  "blade runner 2049": {
    tmdbId: 335984,
    trailerId: "gCcx85zbxz4",
    runtime: "2h 44m",
    directors: ["Denis Villeneuve"],
    cast: [
      { name: "Ryan Gosling", role: "Officer K" },
      { name: "Harrison Ford", role: "Rick Deckard" },
      { name: "Ana de Armas", role: "Joi" },
      { name: "Sylvia Hoeks", role: "Luv" },
      { name: "Robin Wright", role: "Lt. Joshi" },
      { name: "Mackenzie Davis", role: "Mariette" },
      { name: "Dave Bautista", role: "Sapper Morton" },
      { name: "Jared Leto", role: "Niander Wallace" },
    ],
    synopsis: "Thirty years after the events of the first film, a new blade runner, LAPD Officer K, unearths a long-buried secret that has the potential to plunge what's left of society into chaos.",
  },
  "oppenheimer": {
    tmdbId: 872585,
    trailerId: "uYPbbksTx48",
    runtime: "3h 00m",
    directors: ["Christopher Nolan"],
    cast: [
      { name: "Cillian Murphy", role: "J. Robert Oppenheimer" },
      { name: "Emily Blunt", role: "Katherine Oppenheimer" },
      { name: "Matt Damon", role: "Leslie Groves" },
      { name: "Robert Downey Jr.", role: "Lewis Strauss" },
      { name: "Florence Pugh", role: "Jean Tatlock" },
      { name: "Josh Hartnett", role: "Ernest Lawrence" },
      { name: "Casey Affleck", role: "Boris Pash" },
      { name: "Rami Malek", role: "David Hill" },
    ],
    synopsis: "The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb during World War II.",
  },
  "arrival": {
    tmdbId: 329865,
    trailerId: "tFMo3UJ4B4g",
    runtime: "1h 56m",
    directors: ["Denis Villeneuve"],
    cast: [
      { name: "Amy Adams", role: "Louise Banks" },
      { name: "Jeremy Renner", role: "Ian Donnelly" },
      { name: "Forest Whitaker", role: "Colonel Weber" },
      { name: "Michael Stuhlbarg", role: "Agent Halpern" },
      { name: "Mark O'Brien", role: "Captain Marks" },
      { name: "Tzi Ma", role: "General Shang" },
    ],
    synopsis: "Taking place after alien crafts land around the world, an expert linguist is recruited by the military to determine whether they come in peace or are a threat.",
  },

  // Shows
  "arcane": {
    tmdbId: 94605,
    trailerId: "fXmAurh012s",
    runtime: "2 Seasons · 18 Episodes",
    totalUnits: 18,
    unitType: "Ep",
    creators: ["Christian Linke", "Alex Yee"],
    cast: [
      { name: "Hailee Steinfeld", role: "Vi" },
      { name: "Ella Purnell", role: "Jinx" },
      { name: "Katie Leung", role: "Caitlyn" },
      { name: "Kevin Alejandro", role: "Jayce" },
      { name: "Harry Lloyd", role: "Viktor" },
      { name: "Toks Olagundoye", role: "Mel Medarda" },
      { name: "Reed Shannon", role: "Ekko" },
      { name: "Mick Wingert", role: "Heimerdinger" },
    ],
    synopsis: "Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides of a war between magic technologies and incompatible convictions.",
  },
  "severance": {
    tmdbId: 95557,
    trailerId: "xEQP4VVuyrY",
    runtime: "2 Seasons · 19 Episodes",
    totalUnits: 19,
    unitType: "Ep",
    creators: ["Dan Erickson", "Ben Stiller"],
    cast: [
      { name: "Adam Scott", role: "Mark Scout" },
      { name: "Britt Lower", role: "Helly R." },
      { name: "Patricia Arquette", role: "Harmony Cobel" },
      { name: "John Turturro", role: "Irving" },
      { name: "Christopher Walken", role: "Burt" },
      { name: "Zach Cherry", role: "Dylan" },
      { name: "Tramell Tillman", role: "Milchick" },
      { name: "Dichen Lachman", role: "Ms. Casey" },
    ],
    synopsis: "Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives. When a mysterious colleague appears outside of work, it begins a journey to discover the truth about their jobs.",
  },
  "dark": {
    tmdbId: 70523,
    trailerId: "rrwycJ08PSA",
    runtime: "3 Seasons · 26 Episodes",
    totalUnits: 26,
    unitType: "Ep",
    creators: ["Baran bo Odar", "Jantje Friese"],
    cast: [
      { name: "Louis Hofmann", role: "Jonas Kahnwald" },
      { name: "Oliver Masucci", role: "Ulrich Nielsen" },
      { name: "Jördis Triebel", role: "Katharina Nielsen" },
      { name: "Maja Schöne", role: "Hannah Kahnwald" },
      { name: "Karoline Eichhorn", role: "Charlotte Doppler" },
      { name: "Stephan Kampwirth", role: "Peter Doppler" },
      { name: "Andreas Pietschmann", role: "The Stranger" },
      { name: "Dietrich Hollinderbäumer", role: "Adam" },
    ],
    synopsis: "A missing child sets four families on a frantic hunt for answers as they unearth a mind-bending mystery that spans three generations in a small German town.",
  },
  "shōgun": {
    tmdbId: 126308,
    trailerId: "yRfQWY443AA",
    runtime: "1 Season · 10 Episodes",
    totalUnits: 10,
    unitType: "Ep",
    creators: ["Rachel Kondo", "Justin Marks"],
    cast: [
      { name: "Hiroyuki Sanada", role: "Lord Toranaga" },
      { name: "Cosmo Jarvis", role: "John Blackthorne" },
      { name: "Anna Sawai", role: "Toda Mariko" },
      { name: "Tadanobu Asano", role: "Kashigi Yabushige" },
      { name: "Takehiro Hira", role: "Ishido Kazunari" },
      { name: "Tommy Bastow", role: "Father Martin Alvito" },
      { name: "Fumi Nikaido", role: "Ochiba no Kata" },
      { name: "Tokuma Nishioka", role: "Toda Hiromatsu" },
    ],
    synopsis: "In Japan in the year 1600, Lord Yoshii Toranaga is fighting for his life as his enemies on the Council of Regents unite against him, when a mysterious European ship is found stranded in a nearby fishing village.",
  },

  // Books
  "project hail mary": {
    trailerId: null,
    runtime: "496 pages",
    totalUnits: 496,
    unitType: "p",
    authors: ["Andy Weir"],
    cast: [
      { name: "Ryland Grace", role: "Protagonist / Astronaut" },
      { name: "Rocky", role: "Eridian Engineer" },
      { name: "Eva Stratt", role: "Task Force Director" },
      { name: "Yáo Li-Jie", role: "Mission Commander" },
    ],
    synopsis: "Ryland Grace is the sole survivor on a desperate, last-chance mission—and if he fails, humanity and the earth itself are doomed. Except right now, he doesn't know that. He can't even remember his own name.",
  },
  "neuromancer": {
    trailerId: null,
    runtime: "271 pages",
    totalUnits: 271,
    unitType: "p",
    authors: ["William Gibson"],
    cast: [
      { name: "Case", role: "Console Cowboy" },
      { name: "Molly Millions", role: "Street Samurai" },
      { name: "Armitage", role: "Ex-Military Handler" },
      { name: "Peter Riviera", role: "Holographic Thief" },
      { name: "Wintermute", role: "Turing Intelligence" },
    ],
    synopsis: "Case was the sharpest data-thief in the matrix—until he crossed the wrong people and they crippled his nervous system. Now a mysterious employer recruits him for a high-stakes run against an unthinkably powerful AI.",
  },

  // Manga
  "berserk": {
    trailerId: "1LpUeZ3V_0I",
    runtime: "376 chapters",
    totalUnits: 376,
    unitType: "Ch",
    authors: ["Kentaro Miura"],
    cast: [
      { name: "Guts", role: "The Black Swordsman" },
      { name: "Griffith", role: "Leader of the Hawks" },
      { name: "Casca", role: "Commander" },
      { name: "Puck", role: "Elf Companion" },
      { name: "Judeau", role: "Hawk Scout" },
      { name: "Farnese", role: "Holy Iron Chain Leader" },
    ],
    synopsis: "Guts, a former mercenary now known as the 'Black Swordsman', is out for revenge. Born from the corpse of his hanged mother and raised on battlefields, he struggles against his grim destiny while bearing a brand that attracts demons.",
  },
  "chainsaw man": {
    trailerId: "v4yLeNt-kCU",
    runtime: "175 chapters",
    totalUnits: 175,
    unitType: "Ch",
    authors: ["Tatsuki Fujimoto"],
    cast: [
      { name: "Denji", role: "Chainsaw Devil" },
      { name: "Makima", role: "Control Devil" },
      { name: "Aki Hayakawa", role: "Devil Hunter" },
      { name: "Power", role: "Blood Fiend" },
      { name: "Kobeni Higashiyama", role: "Devil Hunter" },
      { name: "Kishibe", role: "Special Division Captain" },
    ],
    synopsis: "Denji is a teenage boy living with a Chainsaw Devil named Pochita. Due to the debt his father left behind, he has been living a rock-bottom life while harvesting devil corpses with Pochita.",
  },
};

function normalizeLookupKey(title = "") {
  return title
    .toLowerCase()
    .replace(/[:\-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// In-memory cache for resolved TMDB details & credits: key -> details
const tmdbDetailsCache = new Map();

/**
 * Quick search to resolve TMDB ID if item only has title/year
 */
async function searchTmdbId(title, category = "Movies", year = null) {
  if (!title) return null;
  const isTv =
    category === "Shows" ||
    category === "TV" ||
    category === "series" ||
    category === "show";
  const endpoint = isTv ? "tv" : "movie";

  const url = buildTmdbUrl(`/search/${endpoint}`, {
    query: title,
    ...(year ? (isTv ? { first_air_date_year: year } : { primary_release_year: year }) : {}),
  });
  if (!url) return null;

  try {
    const res = await fetch(url, API_BASE_URL ? { headers: getAuthHeaders() } : undefined);
    if (!res.ok) return null;
    const data = await res.json();
    return data.results?.[0]?.id || null;
  } catch {
    return null;
  }
}

/**
 * Fetch YouTube trailer and real cast credits with profile headshots from TMDB
 */
async function fetchTmdbTrailerAndCredits(tmdbId, category = "Movies") {
  if (!tmdbId) return null;
  const isTv =
    category === "Shows" ||
    category === "TV" ||
    category === "series" ||
    category === "show";
  const endpoint = isTv ? "tv" : "movie";
  const cacheKey = `${endpoint}-${tmdbId}`;

  if (tmdbDetailsCache.has(cacheKey)) {
    return tmdbDetailsCache.get(cacheKey);
  }

  // Check sessionStorage
  if (typeof window !== "undefined") {
    try {
      const stored = sessionStorage.getItem(`35mm-details-v2-${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        tmdbDetailsCache.set(cacheKey, parsed);
        return parsed;
      }
    } catch {
      // sessionStorage unavailable
    }
  }

  const url = buildTmdbUrl(`/${endpoint}/${tmdbId}`, { append_to_response: "videos,credits" });
  if (!url) return null;
  const fetchOpts = API_BASE_URL ? { headers: getAuthHeaders() } : undefined;

  try {
    let data = null;
    const res = await fetch(url, fetchOpts);
    if (res.ok) {
      data = await res.json();
    } else {
      // Fallback: direct credits endpoint
      const creditsUrl = buildTmdbUrl(`/${endpoint}/${tmdbId}/credits`);
      if (creditsUrl) {
        const creditsRes = await fetch(creditsUrl, fetchOpts);
        if (creditsRes.ok) {
          const creditsData = await creditsRes.json();
          data = { credits: creditsData };
        }
      }
    }

    if (!data) return null;

    const trailerVideo = data.videos?.results?.find(
      (v) =>
        v.site === "YouTube" &&
        (v.type === "Trailer" || v.type === "Teaser")
    );

    let castList = data.credits?.cast || [];
    if (!castList.length) {
      try {
        const creditsUrl = buildTmdbUrl(`/${endpoint}/${tmdbId}/credits`);
        if (creditsUrl) {
          const creditsRes = await fetch(creditsUrl, fetchOpts);
          if (creditsRes.ok) {
            const creditsData = await creditsRes.json();
            castList = creditsData.cast || [];
          }
        }
      } catch {
        // ignore
      }
    }

    // Top 6-8 cast members with real TMDB headshots
    const cast = castList.slice(0, 8).map((c) => ({
      name: c.name,
      role: c.character || c.role || "Cast",
      avatar: c.profile_path
        ? `https://image.tmdb.org/t/p/w185${c.profile_path}`
        : null,
    }));

    const directors = (data.credits?.crew || [])
      .filter((cr) => cr.job === "Director" || cr.job === "Executive Producer")
      .map((cr) => cr.name);

    const seasonEpisodeCounts = {};
    if (isTv && Array.isArray(data.seasons)) {
      data.seasons.forEach((s) => {
        if (s && s.season_number > 0 && s.episode_count > 0) {
          seasonEpisodeCounts[String(s.season_number)] = s.episode_count;
        }
      });
    }

    const result = {
      trailerId: trailerVideo?.key || null,
      runtime: data.runtime
        ? `${Math.floor(data.runtime / 60)}h ${data.runtime % 60}m`
        : data.number_of_seasons
        ? `${data.number_of_seasons} ${data.number_of_seasons === 1 ? "Season" : "Seasons"}`
        : null,
      totalSeasons: data.number_of_seasons || null,
      totalEpisodes: data.number_of_episodes || null,
      seasonEpisodeCounts:
        Object.keys(seasonEpisodeCounts).length > 0 ? seasonEpisodeCounts : null,
      cast: cast.length > 0 ? cast : null,
      directors: directors.length > 0 ? directors : null,
      synopsis: data.overview || null,
    };

    tmdbDetailsCache.set(cacheKey, result);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem(`35mm-details-v2-${cacheKey}`, JSON.stringify(result));
      } catch {
        // ignore
      }
    }

    return result;
  } catch {
    return null;
  }
}

/**
 * Fetch unified media details merging catalog, TMDB, and libraryStore user state.
 *
 * @param {string|object} idOrCandidate
 * @param {string} [typeHint]
 * @returns {Promise<object>} Full enriched media details object
 */
export async function getMediaDetails(idOrCandidate, typeHint = null) {
  const candidate =
    typeof idOrCandidate === "object" && idOrCandidate !== null
      ? idOrCandidate
      : (allMedia.find((m) => m.id === idOrCandidate) || featuredHighlight);

  const title = candidate.title || "Untitled";
  const category =
    candidate.category ||
    typeHint ||
    (candidate.mediaType === "show"
      ? "Shows"
      : candidate.mediaType === "book"
      ? "Books"
      : candidate.mediaType === "manga"
      ? "Manga"
      : "Movies");
  const isReading = category === "Books" || category === "Manga";

  // 1. Fetch current user state from libraryStore
  const userItem = await getLibraryItem(candidate);
  const inLibrary = Boolean(userItem);

  // 2. Lookup local enriched catalog
  const key = normalizeLookupKey(title);
  const matchedCatalogKey = Object.keys(ENRICHED_CATALOG).find(
    (k) => key === k || key.startsWith(k) || k.startsWith(key)
  );
  const localEnriched = matchedCatalogKey ? ENRICHED_CATALOG[matchedCatalogKey] : null;

  // 3. Hydrate reading metadata (Books/Manga) OR TMDB metadata (Movies/Shows)
  let liveReading = null;
  const hasRichReadingFields =
    Boolean(candidate.authors?.length || candidate.author) &&
    Boolean(candidate.synopsis || candidate.overview || candidate.description);
  if (isReading && !hasRichReadingFields && !localEnriched) {
    liveReading = await resolveReadingMetadata(candidate, category);
  }

  let tmdbId =
    !isReading
      ? candidate.tmdbId ||
        candidate.ids?.tmdb ||
        (userItem && userItem.tmdbId) ||
        localEnriched?.tmdbId
      : null;

  if (!isReading && !tmdbId && (category === "Movies" || category === "Shows") && (API_BASE_URL || TMDB_API_KEY)) {
    tmdbId = await searchTmdbId(title, category, candidate.year);
  }

  let liveTmdb = null;
  if (!isReading && tmdbId) {
    liveTmdb = await fetchTmdbTrailerAndCredits(tmdbId, category);
  }

  // Check and resolve real artwork if current poster is missing or placeholder
  let resolvedArt = null;
  const currentPoster = candidate.poster || candidate.poster_url || userItem?.poster || liveReading?.poster;
  if (!currentPoster || isInvalidPoster(currentPoster)) {
    resolvedArt = await resolveMediaPoster(candidate);
  }

  const finalPoster =
    candidate.poster && !isInvalidPoster(candidate.poster)
      ? candidate.poster
      : candidate.poster_url && !isInvalidPoster(candidate.poster_url)
      ? candidate.poster_url
      : userItem?.poster && !isInvalidPoster(userItem.poster)
      ? userItem.poster
      : liveReading?.poster && !isInvalidPoster(liveReading.poster)
      ? liveReading.poster
      : resolvedArt?.poster ||
        (candidate.slug && POSTER_MAP[candidate.slug]) ||
        liveTmdb?.poster ||
        null;

  const finalBackdrop =
    candidate.backdrop && !isInvalidPoster(candidate.backdrop)
      ? candidate.backdrop
      : userItem?.backdrop && !isInvalidPoster(userItem.backdrop)
      ? userItem.backdrop
      : resolvedArt?.backdrop ||
        liveTmdb?.backdrop ||
        finalPoster ||
        null;

  // 4. Synthesize final fields
  const trailerId = isReading
    ? null
    : liveTmdb?.trailerId || localEnriched?.trailerId || candidate.trailerId || null;

  const resolvedAuthors = (() => {
    if (Array.isArray(candidate.authors) && candidate.authors.length > 0) return candidate.authors;
    if (typeof candidate.author === "string" && candidate.author.trim()) {
      return candidate.author.split(",").map((s) => s.trim()).filter(Boolean);
    }
    if (Array.isArray(userItem?.authors) && userItem.authors.length > 0) return userItem.authors;
    if (typeof userItem?.author === "string" && userItem.author.trim()) {
      return userItem.author.split(",").map((s) => s.trim()).filter(Boolean);
    }
    if (Array.isArray(liveReading?.authors) && liveReading.authors.length > 0) return liveReading.authors;
    if (Array.isArray(localEnriched?.authors) && localEnriched.authors.length > 0) return localEnriched.authors;
    return [];
  })();

  const pageCount =
    category === "Books"
      ? Number(
          candidate.pageCount ||
            candidate.progress_total ||
            candidate.progressTotal ||
            candidate.totalUnits ||
            userItem?.pageCount ||
            userItem?.progressTotal ||
            liveReading?.pageCount ||
            localEnriched?.totalUnits ||
            0
        ) || 0
      : 0;

  const chapters =
    category === "Manga"
      ? Number(
          candidate.chapters ||
            candidate.progress_total ||
            candidate.progressTotal ||
            candidate.totalUnits ||
            userItem?.chapters ||
            userItem?.progressTotal ||
            liveReading?.chapters ||
            localEnriched?.totalUnits ||
            0
        ) || 0
      : 0;

  const volumes =
    category === "Manga"
      ? Number(
          candidate.volumes ||
            userItem?.volumes ||
            liveReading?.volumes ||
            localEnriched?.volumes ||
            0
        ) || 0
      : 0;

  const runtime =
    category === "Books"
      ? pageCount > 0
        ? `${pageCount} pages`
        : localEnriched?.runtime || candidate.runtime || "Book"
      : category === "Manga"
      ? volumes > 0 || chapters > 0
        ? formatMangaRuntime(volumes, chapters)
        : localEnriched?.runtime || candidate.runtime || "Manga Series"
      : liveTmdb?.runtime ||
        localEnriched?.runtime ||
        candidate.runtime ||
        (category === "Shows" ? "TV Series" : "Feature Film");

  const synopsis =
    candidate.synopsis ||
    candidate.description ||
    candidate.overview ||
    liveReading?.synopsis ||
    liveTmdb?.synopsis ||
    localEnriched?.synopsis ||
    "An acclaimed title in the 35mm global archives. Explore themes, track your progress, and compare taste with friends.";

  const cast = isReading ? [] : liveTmdb?.cast || localEnriched?.cast || [];

  const creators = isReading
    ? resolvedAuthors
    : localEnriched?.creators ||
      liveTmdb?.directors ||
      localEnriched?.directors ||
      ["Director"];

  const userStatus = userItem?.status || null;
  const userRating = userItem?.rating || null;
  const userProgress = userItem?.progress || null;
  const userProgressPct = userItem?.progressPct ?? 0;
  const userNote = userItem?.note || userItem?.review || "";
  const isFavorite = Boolean(userItem?.favorite);

  const resolvedTotalUnits =
    category === "Books"
      ? pageCount
      : category === "Manga"
      ? chapters
      : localEnriched?.totalUnits || 10;

  return {
    ...candidate,
    id: userItem?.id || candidate.id || `title-${Date.now()}`,
    tmdbId: tmdbId || null,
    title,
    category,
    year: candidate.year || userItem?.year || liveReading?.year || new Date().getFullYear(),
    rating: candidate.rating || candidate.externalRating || userItem?.rating || liveReading?.rating || 4.5,
    poster: finalPoster,
    backdrop: finalBackdrop,
    genres:
      Array.isArray(candidate.genres) && candidate.genres.length > 0
        ? candidate.genres
        : Array.isArray(liveReading?.genres) && liveReading.genres.length > 0
        ? liveReading.genres
        : typeof candidate.genre === "string"
        ? candidate.genre.split("/")
        : isReading
        ? [category]
        : ["Cinema"],
    runtime,
    synopsis,
    cast,
    creators,
    authors: resolvedAuthors,
    author: resolvedAuthors.join(", "),
    pageCount,
    chapters,
    volumes,
    trailerId,
    trailerUrl: trailerId ? `https://www.youtube.com/embed/${trailerId}?autoplay=1&modestbranding=1` : null,
    totalUnits: resolvedTotalUnits,
    unitType: localEnriched?.unitType || (category === "Books" ? "p" : category === "Manga" ? "Ch" : "Ep"),
    totalSeasons: isReading ? null : liveTmdb?.totalSeasons || localEnriched?.totalSeasons || candidate.totalSeasons || null,
    totalEpisodes: isReading ? null : liveTmdb?.totalEpisodes || localEnriched?.totalEpisodes || candidate.totalEpisodes || null,
    seasonEpisodeCounts: isReading ? null : liveTmdb?.seasonEpisodeCounts || localEnriched?.seasonEpisodeCounts || null,
    watchedEpisodes: isReading ? null : userItem?.watchedEpisodes || null,
    // Tracking state
    inLibrary,
    userStatus,
    userRating,
    userProgress,
    userProgressPct,
    userNote,
    isFavorite,
    completedAt: userItem?.completedAt !== undefined ? userItem.completedAt : null,
    completedPrecision: userItem?.completedPrecision !== undefined ? userItem.completedPrecision : null,
    libraryItem: userItem,
  };
}

// Map common show titles to TMDB IDs for offline / title-only lookup
const TITLE_TO_TMDB = {
  "severance": "95557",
  "arcane": "94605",
  "succession": "76331",
  "the bear": "136283",
  "breaking bad": "1396",
  "dark": "70523",
  "stranger things": "66732",
  "shogun": "126308",
  "shōgun": "126308",
  "the 100": "48866",
};

/**
 * Fallback episodes catalog for demo/offline resilience across popular series
 */
const FALLBACK_EPISODES = {
  // Severance (TMDB: 95557)
  "95557": {
    1: [
      { id: "sev-101", episodeNumber: 1, title: "Good News About Hell", runtime: "57m", stillUrl: "https://image.tmdb.org/t/p/w500/u3bZgnGQ9T01sWNhyveQz0wH0Hl.jpg", synopsis: "Mark Scout leads a team at Lumon Industries, whose employees have undergone a severance procedure, which surgically divides their memories between their work and personal lives.", airDate: "2022-02-18" },
      { id: "sev-102", episodeNumber: 2, title: "Half Loop", runtime: "53m", stillUrl: "https://image.tmdb.org/t/p/w500/9yB7tz794tGqD52cT9x3l9wO6.jpg", synopsis: "The team trains new hire Helly on macrodata refinement. Mark meets Petey on the outside.", airDate: "2022-02-18" },
      { id: "sev-103", episodeNumber: 3, title: "In Perpetuity", runtime: "54m", stillUrl: "https://image.tmdb.org/t/p/w500/z0XiwdrCQ9yVIr4O0pxzaAYRxdW.jpg", synopsis: "Mark takes the team on a field trip to the Perpetuity Wing. Cobel investigates Mark's outside activities.", airDate: "2022-02-25" },
      { id: "sev-104", episodeNumber: 4, title: "The You You Are", runtime: "53m", stillUrl: "https://image.tmdb.org/t/p/w500/fbKE87mojpIETWepSbD5Qt741fp.jpg", synopsis: "Helly undergoes an aggressive disciplinary measure. Mark discovers a contraband book left in the conference room.", airDate: "2022-03-04" },
      { id: "sev-105", episodeNumber: 5, title: "The Grim Barbarity of Optics and Design", runtime: "54m", stillUrl: "https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg", synopsis: "Irving forms an unexpected connection with Burt in Optics and Design. The Macrodata Refinement division begins questioning Lumon lore.", airDate: "2022-03-11" },
      { id: "sev-106", episodeNumber: 6, title: "Hide and Seek", runtime: "50m", stillUrl: "https://image.tmdb.org/t/p/w500/ixgFmf1X59PUZam2qbAfskx2gQr.jpg", synopsis: "Cobel brings Devon and Mark together for a lactation consultation. Dylan discovers the Overtime Contingency protocol.", airDate: "2022-03-18" },
      { id: "sev-107", episodeNumber: 7, title: "Defiant Jazz", runtime: "51m", stillUrl: "https://image.tmdb.org/t/p/w500/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg", synopsis: "Milchick activates the Music Dance Experience. Dylan lashes out after learning the truth about his personal life.", airDate: "2022-03-25" },
      { id: "sev-108", episodeNumber: 8, title: "What's for Dinner?", runtime: "48m", stillUrl: "https://image.tmdb.org/t/p/w500/u3bZgnGQ9T01sWNhyveQz0wH0Hl.jpg", synopsis: "The team prepares an unprecedented plan to awaken their innies on the outside world.", airDate: "2022-04-01" },
      { id: "sev-109", episodeNumber: 9, title: "The We We Are", runtime: "43m", stillUrl: "https://image.tmdb.org/t/p/w500/9yB7tz794tGqD52cT9x3l9wO6.jpg", synopsis: "The Overtime Contingency is initiated. Mark, Helly, and Irving awaken in the outside world, racing to expose the truth before time runs out.", airDate: "2022-04-08" },
    ],
    2: [
      { id: "sev-201", episodeNumber: 1, title: "Re-Entry", runtime: "55m", stillUrl: null, synopsis: "Mark faces the immediate fallout of the gala and must navigate new restrictions implemented across the severed floor.", airDate: "2025-01-17" },
      { id: "sev-202", episodeNumber: 2, title: "Cold Harbor", runtime: "52m", stillUrl: null, synopsis: "Helly confronts the Eagan legacy from the inside. Mark searches for clues about Gemma.", airDate: "2025-01-24" },
      { id: "sev-203", episodeNumber: 3, title: "The Board Speaks", runtime: "54m", stillUrl: null, synopsis: "An unexpected directive from the Board throws Cobel and Milchick into strategic conflict.", airDate: "2025-01-31" },
    ]
  },
  // Arcane (TMDB: 94605)
  "94605": {
    1: [
      { id: "arc-101", episodeNumber: 1, title: "Welcome to the Playground", runtime: "43m", stillUrl: "https://image.tmdb.org/t/p/w500/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg", synopsis: "Orphaned sisters Vi and Powder lead a heist in affluent Piltover, triggering dangerous consequences across the underground city of Zaun.", airDate: "2021-11-06" },
      { id: "arc-102", episodeNumber: 2, title: "Some Mysteries Are Better Left Unsolved", runtime: "41m", stillUrl: "https://image.tmdb.org/t/p/w500/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg", synopsis: "Jayce defends his illegal hextech research before the Council while Silco tests a volatile new chemical.", airDate: "2021-11-06" },
      { id: "arc-103", episodeNumber: 3, title: "The Base Violence Necessary for Change", runtime: "44m", stillUrl: "https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg", synopsis: "An epic confrontation unfolds at the cannery, tearing Vi and Powder apart and reshaping the destiny of two cities.", airDate: "2021-11-06" },
      { id: "arc-104", episodeNumber: 4, title: "Happy Progress Day!", runtime: "40m", stillUrl: "https://image.tmdb.org/t/p/w500/fbKE87mojpIETWepSbD5Qt741fp.jpg", synopsis: "Years later, Piltover celebrates its centenary with Hextech flourishing, while Jinx creates chaos on the shipping lanes.", airDate: "2021-11-13" },
      { id: "arc-105", episodeNumber: 5, title: "Everybody Wants to Be My Enemy", runtime: "39m", stillUrl: "https://image.tmdb.org/t/p/w500/ixgFmf1X59PUZam2qbAfskx2gQr.jpg", synopsis: "Caitlyn recruits Vi from Stillwater Prison to track down the culprit behind the gemstone heist in the undercity.", airDate: "2021-11-13" },
      { id: "arc-106", episodeNumber: 6, title: "When These Walls Come Tumbling Down", runtime: "41m", stillUrl: "https://image.tmdb.org/t/p/w500/z0XiwdrCQ9yVIr4O0pxzaAYRxdW.jpg", synopsis: "Vi and Jinx cross paths in the undercity after years of separation, but Silco's influence threatens their fragile reunion.", airDate: "2021-11-13" },
      { id: "arc-107", episodeNumber: 7, title: "The Boy Savior", runtime: "40m", stillUrl: "https://image.tmdb.org/t/p/w500/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg", synopsis: "Ekko leads the Firelights and reveals the truth about the Hextech gemstone to Vi and Caitlyn.", airDate: "2021-11-20" },
      { id: "arc-108", episodeNumber: 8, title: "Oil and Water", runtime: "39m", stillUrl: "https://image.tmdb.org/t/p/w500/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg", synopsis: "Jayce takes drastic action against Silco's shimmer operations, while Mel faces family pressure from Noxus.", airDate: "2021-11-20" },
      { id: "arc-109", episodeNumber: 9, title: "The Monster You Created", runtime: "41m", stillUrl: "https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg", synopsis: "A tense dinner party hosted by Jinx forces Vi, Silco, and Caitlyn to confront their deepest betrayals with catastrophic results.", airDate: "2021-11-20" },
    ],
  },
  // Succession (TMDB: 76331)
  "76331": {
    1: [
      { id: "suc-101", episodeNumber: 1, title: "Celebration", runtime: "62m", stillUrl: null, synopsis: "On his 80th birthday, media titan Logan Roy shocks his family by announcing he has no plans to step down as CEO.", airDate: "2018-06-03" },
      { id: "suc-102", episodeNumber: 2, title: "Shit Show at the Fuck Factory", runtime: "59m", stillUrl: null, synopsis: "Logan's sudden medical emergency sends his children into frantic maneuverings for corporate control.", airDate: "2018-06-10" },
      { id: "suc-103", episodeNumber: 3, title: "Lifeboats", runtime: "58m", stillUrl: null, synopsis: "Kendall attempts to manage an enormous debt crisis threatening the company while Logan remains incapacitated.", airDate: "2018-06-17" },
      { id: "suc-104", episodeNumber: 4, title: "Sad Sack Wasp Trap", runtime: "59m", stillUrl: null, synopsis: "The annual Waystar Royco gala forces the siblings to present a united front while secrets threaten to implode.", airDate: "2018-06-24" },
      { id: "suc-105", episodeNumber: 5, title: "I Went to Market", runtime: "61m", stillUrl: null, synopsis: "Thanksgiving dinner turns into a family warzone as Logan returns to test the loyalty of his inner circle.", airDate: "2018-07-01" },
      { id: "suc-106", episodeNumber: 6, title: "Which Side Are You On?", runtime: "60m", stillUrl: null, synopsis: "Kendall and Roman orchestrate a vote of no confidence against their father, leading to a nail-biting board showdown.", airDate: "2018-07-08" },
      { id: "suc-107", episodeNumber: 7, title: "Austerlitz", runtime: "57m", stillUrl: null, synopsis: "The family convenes for a therapy session in New Mexico that quickly descends into ruthless psychological warfare.", airDate: "2018-07-15" },
      { id: "suc-108", episodeNumber: 8, title: "Prague", runtime: "58m", stillUrl: null, synopsis: "Tom's bachelor party in an underground Manhattan club serves as cover for high-stakes corporate espionage.", airDate: "2018-07-22" },
      { id: "suc-109", episodeNumber: 9, title: "Pre-Nuptial", runtime: "60m", stillUrl: null, synopsis: "The Roy family gathers at an English castle for Shiv and Tom's wedding as hostile takeover maneuvers reach a boiling point.", airDate: "2018-07-29" },
      { id: "suc-110", episodeNumber: 10, title: "Nobody Is Ever Missing", runtime: "66m", stillUrl: null, synopsis: "In the devastating season finale, Kendall's ambitions crumble following a tragic late-night accident, leaving him trapped under Logan's thumb.", airDate: "2018-08-05" },
    ],
  },
  // The Bear (TMDB: 136283)
  "136283": {
    1: [
      { id: "bear-101", episodeNumber: 1, title: "System", runtime: "28m", stillUrl: null, synopsis: "Fine-dining chef Carmy Berzatto returns home to Chicago to run his deceased brother's chaotic Italian beef sandwich shop.", airDate: "2022-06-23" },
      { id: "bear-102", episodeNumber: 2, title: "Hands", runtime: "30m", stillUrl: null, synopsis: "Carmy attempts to modernize the kitchen system, clashing with stubborn cousin Richie and inspiring ambitious newcomer Sydney.", airDate: "2022-06-23" },
      { id: "bear-103", episodeNumber: 3, title: "Brigade", runtime: "29m", stillUrl: null, synopsis: "Sydney institutes the French brigade system to bring order to the line, but tensions flare during prep.", airDate: "2022-06-23" },
      { id: "bear-104", episodeNumber: 4, title: "Dogs", runtime: "31m", stillUrl: null, synopsis: "Carmy and Richie cater a neighborhood children's birthday party while Marcus experiments with donut recipes.", airDate: "2022-06-23" },
      { id: "bear-105", episodeNumber: 5, title: "Sheridan", runtime: "32m", stillUrl: null, synopsis: "A plumbing disaster threatens the lunch rush, forcing Carmy to call in handyman and family friend Fak.", airDate: "2022-06-23" },
      { id: "bear-106", episodeNumber: 6, title: "Ceres", runtime: "30m", stillUrl: null, synopsis: "Sydney develops an off-menu risotto dish while Carmy attends an Al-Anon meeting to process his brother's suicide.", airDate: "2022-06-23" },
      { id: "bear-107", episodeNumber: 7, title: "Review", runtime: "21m", stillUrl: null, synopsis: "Shot in a single breathtaking continuous take, the introduction of online pre-orders turns the kitchen into absolute mayhem.", airDate: "2022-06-23" },
      { id: "bear-108", episodeNumber: 8, title: "Braciole", runtime: "47m", stillUrl: null, synopsis: "Things fall apart and come together as Carmy discovers a letter and a hidden stash of cash from Mikey, paving the way for a fresh start.", airDate: "2022-06-23" },
    ],
  },
  // Breaking Bad (TMDB: 1396)
  "1396": {
    1: [
      { id: "bb-101", episodeNumber: 1, title: "Pilot", runtime: "58m", stillUrl: null, synopsis: "Diagnosed with terminal lung cancer, high school chemistry teacher Walter White teams up with former student Jesse Pinkman to cook methamphetamine.", airDate: "2008-01-20" },
      { id: "bb-102", episodeNumber: 2, title: "Cat's in the Bag...", runtime: "48m", stillUrl: null, synopsis: "Walt and Jesse attempt to dispose of two rival drug dealers, leading to messy complications in Jesse's home.", airDate: "2008-01-27" },
      { id: "bb-103", episodeNumber: 3, title: "...And the Bag's in the River", runtime: "48m", stillUrl: null, synopsis: "Walt wrestles with his conscience as he decides the fate of survivor Krazy-8 in Jesse's basement.", airDate: "2008-02-10" },
      { id: "bb-104", episodeNumber: 4, title: "Cancer Man", runtime: "48m", stillUrl: null, synopsis: "Walt reveals his cancer diagnosis to his family, while Hank begins investigating a mysterious new cook in Albuquerque.", airDate: "2008-02-17" },
      { id: "bb-105", episodeNumber: 5, title: "Gray Matter", runtime: "48m", stillUrl: null, synopsis: "Walt rejects a charitable buyout offer from his former business partners and chooses to stay in the drug trade.", airDate: "2008-02-24" },
      { id: "bb-106", episodeNumber: 6, title: "Crazy Handful of Nothin'", runtime: "48m", stillUrl: null, synopsis: "Walt shaves his head, adopts the alias 'Heisenberg', and visits unhinged kingpin Tuco Salamanca with fulminated mercury.", airDate: "2008-03-02" },
      { id: "bb-107", episodeNumber: 7, title: "A No-Rough-Stuff-Type Deal", runtime: "48m", stillUrl: null, synopsis: "Walt and Jesse pull off a daring chemical heist to meet Tuco's demanding production quota.", airDate: "2008-03-09" },
    ],
  },
  // Dark (TMDB: 70523)
  "70523": {
    1: [
      { id: "dark-101", episodeNumber: 1, title: "Secrets", runtime: "51m", stillUrl: "https://image.tmdb.org/t/p/w500/3jDXL4Xvj3AzDOF6UH1xeyHW8MH.jpg", synopsis: "In 2019, the disappearance of a local boy unleashes panic among the residents of Winden, a small German town surrounded by dense forests and a nuclear power plant.", airDate: "2017-12-01" },
      { id: "dark-102", episodeNumber: 2, title: "Lies", runtime: "44m", stillUrl: "https://image.tmdb.org/t/p/w500/nOpary3p4f9cazyj1bCGkBNoaIS.jpg", synopsis: "A strange boy's body appears from the past, baffling police officer Ulrich Nielsen as ominous clues point to 1986.", airDate: "2017-12-01" },
      { id: "dark-103", episodeNumber: 3, title: "Past and Present", runtime: "45m", stillUrl: null, synopsis: "It's 1986, and Mikkel awakes in the same town thirty-three years earlier, meeting younger versions of his parents.", airDate: "2017-12-01" },
      { id: "dark-104", episodeNumber: 4, title: "Double Lives", runtime: "47m", stillUrl: null, synopsis: "Bizarre occurrences cause Charlotte to suspect that Peter and Franziska are concealing secrets in the woods.", airDate: "2017-12-01" },
      { id: "dark-105", episodeNumber: 5, title: "Truths", runtime: "45m", stillUrl: null, synopsis: "Hannah's obsession with Ulrich reaches dangerous heights while a stranger delivers a mysterious package to Jonas.", airDate: "2017-12-01" },
      { id: "dark-106", episodeNumber: 6, title: "Sic Mundus Creatus Est", runtime: "51m", stillUrl: null, synopsis: "Ulrich explores the caves beneath Winden and discovers a passageway connecting three different eras.", airDate: "2017-12-01" },
      { id: "dark-107", episodeNumber: 7, title: "Crossroads", runtime: "51m", stillUrl: null, synopsis: "Ulrich travels back in time to 1953, where he attempts to alter the future by confronting young Helge Doppler.", airDate: "2017-12-01" },
      { id: "dark-108", episodeNumber: 8, title: "As You Sow, So You Shall Reap", runtime: "50m", stillUrl: null, synopsis: "Ulrich faces arrest in 1953 while Jonas ventures into the caves to bring Mikkel back to the present.", airDate: "2017-12-01" },
      { id: "dark-109", episodeNumber: 9, title: "Everything is Now", runtime: "55m", stillUrl: null, synopsis: "Ulrich remains locked up in 1953 while Claudia Tiedemann uncovers the nuclear plant's buried barrels in 1986.", airDate: "2017-12-01" },
      { id: "dark-110", episodeNumber: 10, title: "Alpha and Omega", runtime: "57m", stillUrl: null, synopsis: "Jonas learns the truth about the time loop and the mysterious Stranger, setting off a paradox that fractures time itself.", airDate: "2017-12-01" },
    ],
  },
  // Stranger Things (TMDB: 66732)
  "66732": {
    1: [
      { id: "st-101", episodeNumber: 1, title: "Chapter One: The Vanishing of Will Byers", runtime: "48m", stillUrl: null, synopsis: "On his way home from a friend's house, young Will Byers encounters something terrifying in the woods of Hawkins, Indiana.", airDate: "2016-07-15" },
      { id: "st-102", episodeNumber: 2, title: "Chapter Two: The Weirdo on Maple Street", runtime: "55m", stillUrl: null, synopsis: "Mike, Dustin, and Lucas shelter a telekinetic girl named Eleven while Chief Hopper investigates Will's disappearance.", airDate: "2016-07-15" },
      { id: "st-103", episodeNumber: 3, title: "Chapter Three: Holly, Jolly", runtime: "51m", stillUrl: null, synopsis: "An increasingly frantic Joyce tries to communicate with Will through Christmas lights as Hawkins Lab investigates breach protocols.", airDate: "2016-07-15" },
      { id: "st-104", episodeNumber: 4, title: "Chapter Four: The Body", runtime: "50m", stillUrl: null, synopsis: "Refusing to believe Will is dead, Joyce investigates the coroner while the boys use walkie-talkies to contact the other side.", airDate: "2016-07-15" },
      { id: "st-105", episodeNumber: 5, title: "Chapter Five: The Flea and the Acrobat", runtime: "52m", stillUrl: null, synopsis: "Hopper breaks into Hawkins Lab while the boys learn about alternate dimensions from their science teacher Mr. Clarke.", airDate: "2016-07-15" },
      { id: "st-106", episodeNumber: 6, title: "Chapter Six: The Monster", runtime: "46m", stillUrl: null, synopsis: "Jonathan and Nancy hunt the creature while Eleven has flashbacks to her experiments in the sensory deprivation tank.", airDate: "2016-07-15" },
      { id: "st-107", episodeNumber: 7, title: "Chapter Seven: The Bathtub", runtime: "42m", stillUrl: null, synopsis: "The kids construct a makeshift deprivation tank in the school gymnasium to help Eleven locate Will and the Demogorgon.", airDate: "2016-07-15" },
      { id: "st-108", episodeNumber: 8, title: "Chapter Eight: The Upside Down", runtime: "55m", stillUrl: null, synopsis: "Hopper and Joyce enter the Upside Down to rescue Will, while the kids face a climactic showdown with the Demogorgon at school.", airDate: "2016-07-15" },
    ],
  },
  // Shōgun (TMDB: 126308)
  "126308": {
    1: [
      { id: "sh-101", episodeNumber: 1, title: "Anjin", runtime: "70m", stillUrl: "https://image.tmdb.org/t/p/w500/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg", synopsis: "English navigator John Blackthorne is shipwrecked in Japan and taken captive as Lord Toranaga maneuvers against his rivals in Osaka.", airDate: "2024-02-27" },
      { id: "sh-102", episodeNumber: 2, title: "Servants of Two Masters", runtime: "59m", stillUrl: null, synopsis: "Toranaga tests Blackthorne's knowledge of European politics and religion, naming Toda Mariko as his official interpreter.", airDate: "2024-02-27" },
      { id: "sh-103", episodeNumber: 3, title: "Tomorrow is Tomorrow", runtime: "56m", stillUrl: null, synopsis: "Toranaga stages a daring escape from Osaka disguised in a palanquin, surviving an assassin ambush with Blackthorne's help.", airDate: "2024-03-05" },
      { id: "sh-104", episodeNumber: 4, title: "The Eightfold Fence", runtime: "58m", stillUrl: null, synopsis: "Blackthorne trains Toranaga's samurai in Western naval gunnery while Mariko helps him understand the bushido code.", airDate: "2024-03-12" },
      { id: "sh-105", episodeNumber: 5, title: "Broken to the Fist", runtime: "57m", stillUrl: null, synopsis: "A catastrophic earthquake strikes Ajiro, endangering Toranaga's army as Buntaro returns unexpectedly.", airDate: "2024-03-19" },
      { id: "sh-106", episodeNumber: 6, title: "Ladies of the Willow World", runtime: "56m", stillUrl: null, synopsis: "Toranaga reflects on his past alliances while Mariko escorts Blackthorne to a tea house in the Willow World.", airDate: "2024-03-26" },
      { id: "sh-107", episodeNumber: 7, title: "A Stick of Time", runtime: "58m", stillUrl: null, synopsis: "Toranaga meets with his estranged brother Saeki, who delivers an ultimatum from the Council of Regents.", airDate: "2024-04-02" },
      { id: "sh-108", episodeNumber: 8, title: "The Abyss of Life", runtime: "59m", stillUrl: null, synopsis: "Toranaga feigns complete surrender to lure his enemies into overconfidence, leading to a heartbreaking sacrifice by Hiromatsu.", airDate: "2024-04-09" },
      { id: "sh-109", episodeNumber: 9, title: "Crimson Sky", runtime: "61m", stillUrl: null, synopsis: "Mariko travels to Osaka on Toranaga's behalf, defying Ishido in a breathtaking demonstration of samurai resolve.", airDate: "2024-04-16" },
      { id: "sh-110", episodeNumber: 10, title: "A Dream of a Dream", runtime: "64m", stillUrl: null, synopsis: "In the stunning finale, the aftermath of Mariko's sacrifice secures Toranaga's victory and shapes the future of Japan.", airDate: "2024-04-23" },
    ],
  },
  // The 100 (TMDB: 48866)
  "48866": {
    1: [
      { id: "t100-101", episodeNumber: 1, title: "Pilot", runtime: "43m", stillUrl: null, synopsis: "Ninety-seven years after nuclear apocalypse, 100 juvenile delinquents are sent down from an orbiting space station to see if Earth is survivable.", airDate: "2014-03-19" },
      { id: "t100-102", episodeNumber: 2, title: "Earth Skills", runtime: "42m", stillUrl: null, synopsis: "Having discovered that Jasper may still be alive, Clarke, Bellamy, Octavia, Finn, and Monty set out on a rescue mission.", airDate: "2014-03-26" },
      { id: "t100-103", episodeNumber: 3, title: "Earth Kills", runtime: "43m", stillUrl: null, synopsis: "A terrifying acidic yellow fog sweeps through the forest, forcing the hundred to take shelter.", airDate: "2014-04-02" },
      { id: "t100-104", episodeNumber: 4, title: "Murphy's Law", runtime: "41m", stillUrl: null, synopsis: "After Wells is murdered, panic erupts in the camp and suspicion falls on Murphy.", airDate: "2014-04-09" },
      { id: "t100-105", episodeNumber: 5, title: "Twilight's Last Gleaming", runtime: "42m", stillUrl: null, synopsis: "On the Ark, Abby and Kane must make a tragic sacrifice to preserve the station's dwindling oxygen supply.", airDate: "2014-04-16" },
    ]
  }
};

function generateFallbackEpisodes(tmdbId, seasonNumber, showTitle = "Episode") {
  const count = 8;
  const episodes = [];
  for (let i = 1; i <= count; i++) {
    episodes.push({
      id: `ep-${tmdbId || "tv"}-s${seasonNumber}-e${i}`,
      episodeNumber: i,
      title: `${showTitle} · Episode ${i}`,
      runtime: "52m",
      stillUrl: null,
      synopsis: `Episode ${i} of Season ${seasonNumber}. Characters confront escalating stakes, personal conflicts, and dramatic revelations.`,
      airDate: null,
    });
  }
  return episodes;
}

const seasonEpisodesCache = new Map();

/**
 * Fetch season episodes from TMDB with offline fallback catalog.
 *
 * @param {string|number|object} tmdbIdOrItem TMDB ID, title string, or media candidate object
 * @param {number} [seasonNumber=1] Season number (1-indexed)
 * @returns {Promise<Array<{ id: string|number, episodeNumber: number, title: string, runtime: string|null, stillUrl: string|null, synopsis: string, airDate: string|null }>>}
 */
export async function getSeasonEpisodes(tmdbIdOrItem, seasonNumber = 1) {
  let tmdbId = null;
  let showTitle = "";

  if (typeof tmdbIdOrItem === "object" && tmdbIdOrItem !== null) {
    tmdbId = tmdbIdOrItem.tmdbId || tmdbIdOrItem.id;
    showTitle = tmdbIdOrItem.title || "";
  } else if (typeof tmdbIdOrItem === "string" && isNaN(Number(tmdbIdOrItem))) {
    showTitle = tmdbIdOrItem;
    const norm = normalizeLookupKey(tmdbIdOrItem);
    tmdbId = TITLE_TO_TMDB[norm] || null;
  } else if (tmdbIdOrItem !== undefined && tmdbIdOrItem !== null) {
    tmdbId = String(tmdbIdOrItem);
  }

  const sNum = Math.max(1, Number(seasonNumber) || 1);
  const cacheKey = `${tmdbId || showTitle}-s${sNum}`;

  if (seasonEpisodesCache.has(cacheKey)) {
    return seasonEpisodesCache.get(cacheKey);
  }

  // Check sessionStorage
  if (typeof window !== "undefined") {
    try {
      const stored = sessionStorage.getItem(`35mm-episodes-${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        seasonEpisodesCache.set(cacheKey, parsed);
        return parsed;
      }
    } catch {
      // ignore
    }
  }

  // 1. If tmdbId exists and proxy or TMDB_API_KEY is available, fetch live TMDB
  if (tmdbId && !isNaN(Number(tmdbId)) && (API_BASE_URL || TMDB_API_KEY)) {
    const seasonUrl = buildTmdbUrl(`/tv/${tmdbId}/season/${sNum}`, { language: "en-US" });
    if (seasonUrl) {
      try {
        const res = await fetch(seasonUrl, API_BASE_URL ? { headers: getAuthHeaders() } : undefined);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.episodes) && data.episodes.length > 0) {
          const formatted = data.episodes.map((ep) => ({
            id: ep.id,
            episodeNumber: ep.episode_number,
            title: ep.name || `Episode ${ep.episode_number}`,
            runtime: ep.runtime ? `${ep.runtime}m` : null,
            stillUrl: ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : null,
            synopsis: ep.overview || "",
            airDate: ep.air_date || null,
          }));

          seasonEpisodesCache.set(cacheKey, formatted);
          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem(`35mm-episodes-${cacheKey}`, JSON.stringify(formatted));
            } catch {
              // ignore
            }
          }
          return formatted;
        }
      }
    } catch (err) {
      console.warn("TMDB Season episodes fetch failed, falling back to local catalog:", err);
    }
    }
  }

  // 2. Local deterministic fallback catalog
  const idStr = String(tmdbId || "");
  const normTitle = normalizeLookupKey(showTitle);
  const matchedKey = idStr || TITLE_TO_TMDB[normTitle];

  if (matchedKey && FALLBACK_EPISODES[matchedKey]) {
    const showSeasons = FALLBACK_EPISODES[matchedKey];
    const seasonEps = showSeasons[sNum] || showSeasons[1];
    if (seasonEps && seasonEps.length > 0) {
      seasonEpisodesCache.set(cacheKey, seasonEps);
      return seasonEps;
    }
  }

  // 3. Deterministic generated fallback
  const generated = generateFallbackEpisodes(tmdbId, sNum, showTitle || "Episode");
  seasonEpisodesCache.set(cacheKey, generated);
  return generated;
}
