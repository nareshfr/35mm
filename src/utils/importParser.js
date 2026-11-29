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
 * @typedef {'letterboxd'|'netflix'|'goodreads'|'generic'} ImportSource
 */

/**
 * Detect which platform exported this CSV from its header columns.
 * @param {string[]} headers
 * @returns {ImportSource}
 */
export function detectSource(headers) {
  const h = new Set(headers);
  if (
    h.has("letterboxd uri") ||
    (h.has("name") && h.has("year") && (h.has("rating") || h.has("watched date") || h.has("date")))
  ) {
    return "letterboxd";
  }
  if (h.has("profile name") || (h.has("title") && h.has("date") && headers.length <= 3)) {
    return "netflix";
  }
  if (h.has("exclusive shelf") || h.has("my rating") || h.has("number of pages")) {
    return "goodreads";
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

function parseNetflix(rows) {
  const showsSeen = new Map();
  const movies = [];

  rows.forEach((r) => {
    const raw = (r.title || "").trim();
    if (!raw) return;
    const completedAt = normalizeImportDate(r.date || "");

    // Detect "Show Title: Season X: Episode" or "Show Title: Limited Series: Episode"
    const parts = raw.split(":").map((p) => p.trim());
    const looksLikeShowSeason =
      parts.length >= 3 ||
      (parts.length === 2 &&
        /^(season|series|part|volume|book|chapter|limited series)\b/i.test(parts[1]));

    if (looksLikeShowSeason && parts[0]) {
      const showTitle = parts[0];
      const existing = showsSeen.get(showTitle.toLowerCase());
      if (!existing || (completedAt && (!existing.completedAt || completedAt > existing.completedAt))) {
        showsSeen.set(showTitle.toLowerCase(), {
          title: showTitle,
          category: "Shows",
          status: "Completed",
          year: null,
          rating: null,
          completedAt,
          source: "netflix",
        });
      }
    } else {
      movies.push({
        title: raw,
        category: "Movies",
        status: "Completed",
        year: null,
        rating: null,
        completedAt,
        source: "netflix",
      });
    }
  });

  return [...movies, ...showsSeen.values()];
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

function parseGeneric(rows) {
  const categoryMap = {
    movie: "Movies",
    movies: "Movies",
    film: "Movies",
    films: "Movies",
    show: "Shows",
    shows: "Shows",
    tv: "Shows",
    series: "Shows",
    book: "Books",
    books: "Books",
    manga: "Manga",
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
  };

  return rows
    .filter((r) => (r.title || r.name || "").trim())
    .map((r) => {
      const title = (r.title || r.name || "").trim();
      const rawCategory = (r.type || r.category || r.media_type || "movie").toLowerCase().trim();
      const category = categoryMap[rawCategory] || "Movies";
      const rawStatus = (r.status || "planned").toLowerCase().trim();
      const status = statusMap[rawStatus] || "Planned";
      const year = parseInt(r.year, 10) || null;
      const rating = clampHalfStarRating(r.rating, true);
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
 * @param {{ filename?: string }} [options]
 * @returns {{ source: ImportSource, items: NormalizedItem[] }}
 */
export function parseImportCSV(csvText, options = {}) {
  const { headers, rows } = parseCSV(csvText);
  const source = detectSource(headers);

  let items;
  switch (source) {
    case "letterboxd":
      items = parseLetterboxd(rows, headers, options);
      break;
    case "netflix":
      items = parseNetflix(rows);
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
