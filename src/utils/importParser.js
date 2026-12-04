/**
 * importParser.js — Zero-dependency RFC-4180 CSV parser + multi-platform normalizer.
 *
 * Supported sources: Letterboxd, Netflix, Goodreads, Generic CSV.
 * Returns normalized library items ready for libraryStore / public.library_items upsert.
 */

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clampHalfStarRating(rawVal, allowTenScale = false) {
  const num = parseFloat(rawVal);
  if (!Number.isFinite(num) || num <= 0) return null;
  const scaled = allowTenScale && num > 5 ? num / 2 : num;
  const clamped = Math.min(5, Math.max(0.5, scaled));
  return Number((Math.round(clamped * 2) / 2).toFixed(1));
}

function normalizeImportDate(rawDate) {
  const s = String(rawDate || "").trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // MM/DD/YYYY or M/D/YY (common in Netflix exports)
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slashMatch) {
    const a = parseInt(slashMatch[1], 10);
    const b = parseInt(slashMatch[2], 10);
    let y = parseInt(slashMatch[3], 10);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    // If first part > 12, it must be DD/MM/YYYY
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return null;
}

// ─── RFC-4180 Parser ────────────────────────────────────────────────────────

/**
 * Parse a raw CSV string into an array of row objects keyed by header columns.
 * Handles quoted fields (commas + newlines inside quotes) and UTF-8 BOM.
 * @param {string} text
 * @returns {{ headers: string[], rows: Record<string,string>[] }}
 */
export function parseCSV(text) {
  const cleanText = String(text || "").replace(/^\uFEFF/, "");
  const normalized = cleanText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const records = [];
  let row = [];
  let field = "";
  let inQuote = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '"') {
      if (inQuote && normalized[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === "," && !inQuote) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" && !inQuote) {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        records.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      records.push(row);
    }
  }

  const headers = (records[0] || []).map((h) => h.toLowerCase().trim());
  const rows = records.slice(1).map((vals) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? "";
    });
    return obj;
  });

  return { headers, rows };
}

// ─── Source Detection ────────────────────────────────────────────────────────

/**
 * @typedef {'letterboxd'|'netflix'|'prime'|'imdb'|'goodreads'|'generic'} ImportSource
 */

/**
 * Detect which platform exported this CSV from its header columns (and optional filename/platform hint).
 * @param {string[]} headers
 * @param {{ filename?: string, platform?: string }} [options]
 * @returns {ImportSource}
 */
export function detectSource(headers, options = {}) {
  const h = new Set(headers);
  const filename = String(options?.filename || "").toLowerCase();
  const hintPlatform = String(options?.platform || "").toLowerCase();

  if (
    h.has("letterboxd uri") ||
    (h.has("name") && h.has("year") && (h.has("rating") || h.has("watched date") || h.has("date")))
  ) {
    return "letterboxd";
  }
  if (h.has("exclusive shelf") || h.has("my rating") || h.has("number of pages")) {
    return "goodreads";
  }
  if (h.has("title type") && (h.has("your rating") || h.has("const") || h.has("imdb rating"))) {
    return "imdb";
  }
  if (
    h.has("playback date") ||
    h.has("video title") ||
    h.has("playback start datetime") ||
    h.has("playback period") ||
    (h.has("title") && (h.has("date watched") || h.has("asin") || h.has("asset type"))) ||
    ((h.has("title") || h.has("video title")) &&
      (h.has("date") || h.has("playback date")) &&
      (hintPlatform === "prime" || filename.includes("prime")))
  ) {
    return "prime";
  }
  if (h.has("profile name") || (h.has("title") && h.has("date") && headers.length <= 3)) {
    return "netflix";
  }
  return "generic";
}

// ─── Normalizers ─────────────────────────────────────────────────────────────

/** @typedef {{ title: string, category: string, status: string, year: number|null, rating: number|null, completedAt: string|null, author?: string, source: ImportSource }} NormalizedItem */

function parseLetterboxd(rows, headers, options = {}) {
  const h = new Set(headers);
  const filename = String(options.filename || "").toLowerCase();
  const isWatchlistFile =
    filename.includes("watchlist") || (!h.has("rating") && !h.has("watched date") && !h.has("date"));

  return rows
    .filter((r) => (r.name || r.title || "").trim())
    .map((r) => {
      const title = (r.name || r.title || "").trim();
      const year = parseInt(r.year, 10) || null;
      const rating = clampHalfStarRating(r.rating, false);
      const rawDate = r["watched date"] || r.date || "";
      const completedAt = isWatchlistFile ? null : normalizeImportDate(rawDate);
      const status = isWatchlistFile ? "Planned" : completedAt || rating ? "Completed" : "Planned";
      return {
        title,
        category: "Movies",
        status,
        year,
        rating,
        completedAt,
        source: "letterboxd",
      };
    });
}

function parseNetflixSeasonToken(segment) {
  const s = String(segment || "").trim();
  if (!s) return null;
  const numMatch = s.match(/^(?:season|series|part|volume|vol\.?|book)\s+(\d+)$/i);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  if (/^limited\s+series$/i.test(s)) return 1;
  return null;
}

function addNetflixEpisode(showsMap, showTitle, seasonNumber, episodeTitle, date, sourceName = "netflix") {
  const cleanShow = String(showTitle || "").trim();
  if (!cleanShow) return;
  const key = cleanShow.toLowerCase();
  const sNum = Math.max(1, parseInt(seasonNumber, 10) || 1);
  const cleanEp = String(episodeTitle || "").trim();

  let entry = showsMap.get(key);
  if (!entry) {
    entry = {
      title: cleanShow,
      category: "Shows",
      status: "In Progress",
      year: null,
      rating: null,
      completedAt: null,
      latestWatchedDate: null,
      episodes: [],
      _epIndexByKey: new Map(),
      source: sourceName,
    };
    showsMap.set(key, entry);
  }

  if (date && (!entry.latestWatchedDate || date > entry.latestWatchedDate)) {
    entry.latestWatchedDate = date;
  }

  const epKey = cleanEp
    ? `${sNum}::${cleanEp.toLowerCase()}`
    : `${sNum}::__row_${entry.episodes.length}`;
  const existingIdx = entry._epIndexByKey.get(epKey);
  if (existingIdx !== undefined) {
    const prevEp = entry.episodes[existingIdx];
    if (date && (!prevEp.date || date > prevEp.date)) {
      prevEp.date = date;
    }
    return;
  }

  entry._epIndexByKey.set(epKey, entry.episodes.length);
  entry.episodes.push({
    seasonNumber: sNum,
    episodeTitle: cleanEp,
    date: date || null,
  });
}

function parseStreamingHistory(rows, sourceName = "netflix") {
  const showsMap = new Map();
  const pendingRows = [];
  const prefixCounts = new Map();

  // Pass 1: Pattern A (Show: Season X / Show - Season X / Part X / Volume X / Limited Series: EpisodeTitle)
  rows.forEach((r) => {
    const raw = (r.title || r["video title"] || r["playback title"] || "").trim();
    if (!raw) return;
    const watchedDate = normalizeImportDate(
      r["playback date"] || r.date || r["date watched"] || r["start date"] || r["playback start datetime"] || ""
    );
    const normalizedRaw = raw.replace(
      /\s+[-–—]\s+(?=(?:season|series|part|volume|vol\.?|book|limited\s+series)\b)/gi,
      ": "
    );
    const parts = normalizedRaw
      .split(":")
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length >= 3) {
      const s1 = parseNetflixSeasonToken(parts[1]);
      if (s1 !== null) {
        addNetflixEpisode(showsMap, parts[0], s1, parts.slice(2).join(": "), watchedDate, sourceName);
        return;
      }
      if (parts.length >= 4) {
        const s2 = parseNetflixSeasonToken(parts[2]);
        if (s2 !== null) {
          addNetflixEpisode(
            showsMap,
            `${parts[0]}: ${parts[1]}`,
            s2,
            parts.slice(3).join(": "),
            watchedDate,
            sourceName
          );
          return;
        }
      }
    }

    if (parts.length === 2 && /^(?:season|series|limited\s+series)\b/i.test(parts[1])) {
      const s1 = parseNetflixSeasonToken(parts[1]) || 1;
      addNetflixEpisode(showsMap, parts[0], s1, "", watchedDate, sourceName);
      return;
    }

    if (parts.length >= 2 && parts[0]) {
      const prefixKey = parts[0].toLowerCase();
      prefixCounts.set(prefixKey, (prefixCounts.get(prefixKey) || 0) + 1);
    }
    pendingRows.push({ raw, parts, watchedDate });
  });

  // Pass 2: Pattern B (2+ rows sharing "Prefix: SubTitle" -> group as Shows S1; single row -> Movies)
  const movies = [];
  pendingRows.forEach(({ raw, parts, watchedDate }) => {
    const prefixKey = parts.length >= 2 && parts[0] ? parts[0].toLowerCase() : null;
    const sharedPrefix =
      prefixKey && ((prefixCounts.get(prefixKey) || 0) >= 2 || showsMap.has(prefixKey));

    if (sharedPrefix) {
      addNetflixEpisode(showsMap, parts[0], 1, parts.slice(1).join(": "), watchedDate, sourceName);
    } else {
      movies.push({
        title: raw,
        category: "Movies",
        status: "Completed",
        year: null,
        rating: null,
        completedAt: watchedDate,
        latestWatchedDate: watchedDate,
        source: sourceName,
      });
    }
  });

  const shows = Array.from(showsMap.values()).map((entry) => {
    const { _epIndexByKey, ...rest } = entry;
    void _epIndexByKey;
    return {
      ...rest,
      episodeCount: rest.episodes.length,
    };
  });

  return [...movies, ...shows];
}

function normalizeEpisodeTitle(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripEpisodePrefix(str) {
  return normalizeEpisodeTitle(str)
    .replace(/^(?:episode|ep|chapter|part)\s*\d+\s*/, "")
    .trim();
}

/**
 * Match Netflix episode entries for a single season against TMDB season episodes.
 * Falls back to marking sequential episodes [1..count] for any unmatched rows.
 */
export function matchNetflixSeasonEpisodes(netflixEpisodes = [], tmdbEpisodes = []) {
  const matched = new Set();
  let unmatchedCount = 0;

  const tmdbList = Array.isArray(tmdbEpisodes) ? tmdbEpisodes : [];

  netflixEpisodes.forEach((row) => {
    const rawN = normalizeEpisodeTitle(row?.episodeTitle);
    const strippedN = stripEpisodePrefix(row?.episodeTitle);
    let hit = null;

    if (rawN && tmdbList.length > 0) {
      hit =
        tmdbList.find((ep) => normalizeEpisodeTitle(ep.title) === rawN) ||
        (strippedN
          ? tmdbList.find((ep) => stripEpisodePrefix(ep.title) === strippedN)
          : null) ||
        tmdbList.find((ep) => {
          const tRaw = normalizeEpisodeTitle(ep.title);
          const tStripped = stripEpisodePrefix(ep.title);
          return (
            (rawN.length >= 4 && (tRaw.includes(rawN) || rawN.includes(tRaw))) ||
            (strippedN.length >= 4 &&
              tStripped.length >= 4 &&
              (tStripped.includes(strippedN) || strippedN.includes(tStripped)))
          );
        });

      if (!hit) {
        const epNumMatch = String(row?.episodeTitle || "")
          .trim()
          .match(/^(?:episode|ep\.?)\s*(\d+)$/i);
        if (epNumMatch) {
          const num = parseInt(epNumMatch[1], 10);
          hit = tmdbList.find((ep) => Number(ep.episodeNumber) === num) || null;
        }
      }
    }

    if (hit && Number(hit.episodeNumber) > 0) {
      matched.add(Number(hit.episodeNumber));
    } else {
      unmatchedCount += 1;
    }
  });

  if (unmatchedCount > 0) {
    const totalCap =
      tmdbList.length > 0
        ? tmdbList.length
        : Math.max(matched.size + unmatchedCount, netflixEpisodes.length);

    if (matched.size === 0) {
      const count = Math.min(netflixEpisodes.length, totalCap);
      for (let e = 1; e <= count; e++) {
        matched.add(e);
      }
    } else {
      let remaining = unmatchedCount;
      for (let e = 1; e <= totalCap && remaining > 0; e++) {
        if (!matched.has(e)) {
          matched.add(e);
          remaining -= 1;
        }
      }
    }
  }

  return Array.from(matched).sort((a, b) => a - b);
}

function parseGoodreads(rows) {
  return rows
    .filter((r) => (r.title || "").trim())
    .map((r) => {
      const title = (r.title || "").trim();
      const author = (r.author || r["author l-f"] || "").trim();
      const year = parseInt(r["original publication year"] || r["year published"], 10) || null;
      const rating = clampHalfStarRating(r["my rating"], false);
      const shelf = (r["exclusive shelf"] || "").trim().toLowerCase();
      const statusMap = {
        read: "Completed",
        "currently-reading": "In Progress",
        "to-read": "Planned",
      };
      const status = statusMap[shelf] || "Planned";
      const completedAt = status === "Completed" ? normalizeImportDate(r["date read"] || "") : null;
      return {
        title,
        author: author || undefined,
        category: "Books",
        status,
        year,
        rating,
        completedAt,
        source: "goodreads",
      };
    });
}

function parseIMDb(rows) {
  return rows
    .filter((r) => (r.title || r["original title"] || "").trim())
    .map((r) => {
      const title = (r.title || r["original title"] || "").trim();
      const rawType = (r["title type"] || "").toLowerCase().trim();
      const isShow =
        rawType.includes("tv series") ||
        rawType.includes("tv mini") ||
        rawType.includes("tv episode") ||
        rawType.includes("tv short");
      const category = isShow ? "Shows" : "Movies";
      const year = parseInt(r.year, 10) || null;
      const rawNum = parseFloat(r["your rating"]);
      const rating =
        Number.isFinite(rawNum) && rawNum > 0
          ? Number((Math.round(Math.min(5, Math.max(0.5, rawNum / 2)) * 2) / 2).toFixed(1))
          : null;
      const completedAt = normalizeImportDate(r["date rated"] || "");
      const status = rating || completedAt ? "Completed" : "Planned";
      return {
        title,
        category,
        status,
        year,
        rating,
        completedAt: status === "Completed" ? completedAt : null,
        source: "imdb",
      };
    });
}

function parseGeneric(rows) {
  const categoryMap = {
    movie: "Movies",
    movies: "Movies",
    film: "Movies",
    films: "Movies",
    show: "Shows",
    shows: "Shows",
    tv: "Shows",
    "tv series": "Shows",
    series: "Shows",
    anime: "Shows",
    book: "Books",
    books: "Books",
    manga: "Manga",
    manhwa: "Manga",
  };
  const statusMap = {
    completed: "Completed",
    watched: "Completed",
    read: "Completed",
    done: "Completed",
    finished: "Completed",
    "in progress": "In Progress",
    "currently watching": "In Progress",
    "currently reading": "In Progress",
    watching: "In Progress",
    reading: "In Progress",
    planned: "Planned",
    watchlist: "Planned",
    "to-read": "Planned",
    "want to watch": "Planned",
    "plan to watch": "Planned",
    "plan to read": "Planned",
  };

  return rows
    .filter((r) => (r.title || r.name || r.series_title || r.book_title || "").trim())
    .map((r) => {
      const title = (r.title || r.name || r.series_title || r.book_title || "").trim();
      const rawCategory = (
        r.type ||
        r.category ||
        r.media_type ||
        (r.series_animedb_id ? "anime" : r.manga_mangadb_id ? "manga" : "movie")
      )
        .toLowerCase()
        .trim();
      const category = categoryMap[rawCategory] || "Movies";
      const rawStatus = (r.status || r.my_status || "planned").toLowerCase().trim();
      const status = statusMap[rawStatus] || "Planned";
      const year = parseInt(r.year || r.release_year, 10) || null;
      const rating = clampHalfStarRating(r.rating || r.my_score || r["your rating"], true);
      const completedAt =
        status === "Completed" ? normalizeImportDate(r.completed_at || r.date || "") : null;
      return {
        title,
        category,
        status,
        year,
        rating,
        completedAt,
        source: "generic",
      };
    });
}

// ─── Main Entry ──────────────────────────────────────────────────────────────

/**
 * Parse a CSV file text into normalized library items.
 *
 * @param {string} csvText
 * @param {{ filename?: string, platform?: string }} [options]
 * @returns {{ source: ImportSource, items: NormalizedItem[] }}
 */
export function parseImportCSV(csvText, options = {}) {
  const { headers, rows } = parseCSV(csvText);
  const source = detectSource(headers, options);

  let items;
  switch (source) {
    case "letterboxd":
      items = parseLetterboxd(rows, headers, options);
      break;
    case "netflix":
      items = parseStreamingHistory(rows, "netflix");
      break;
    case "prime":
      items = parseStreamingHistory(rows, "prime");
      break;
    case "imdb":
      items = parseIMDb(rows);
      break;
    case "goodreads":
      items = parseGoodreads(rows);
      break;
    default:
      items = parseGeneric(rows);
  }

  const cleaned = items.filter((it) => it.title && it.title.length > 0);
  return { source, items: cleaned };
}

/**
 * Deduplicate incoming items against an existing library snapshot.
 * Matches on title (case-insensitive) + optional year (when both have years) + category.
 *
 * @param {NormalizedItem[]} incoming
 * @param {{ title: string, year?: number|null, category?: string }[]} existing
 * @returns {{ unique: NormalizedItem[], duplicates: NormalizedItem[] }}
 */
export function deduplicateImport(incoming, existing) {
  const existingExactKeys = new Set();
  const existingTitleCatKeys = new Set();

  (existing || []).forEach((it) => {
    const t = (it.title || "").toLowerCase().trim();
    if (!t) return;
    const cat = it.category || "";
    existingExactKeys.add(`${t}:${it.year || ""}:${cat}`);
    existingTitleCatKeys.add(`${t}:${cat}`);
  });

  const unique = [];
  const duplicates = [];

  incoming.forEach((item) => {
    const t = item.title.toLowerCase().trim();
    const cat = item.category || "";
    const exactKey = `${t}:${item.year || ""}:${cat}`;
    const titleCatKey = `${t}:${cat}`;

    // If incoming has no year (e.g. Netflix) match on title+category; if both have years match exact
    const isDuplicate = item.year
      ? existingExactKeys.has(exactKey)
      : existingTitleCatKeys.has(titleCatKey);

    if (isDuplicate) {
      duplicates.push(item);
    } else {
      unique.push(item);
      existingExactKeys.add(exactKey);
      existingTitleCatKeys.add(titleCatKey);
    }
  });

  return { unique, duplicates };
}
