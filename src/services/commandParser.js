/**
 * Command Parser Service (Frontend Stub -> Future LLM Endpoint)
 *
 * Parses Spotlight slash-commands into structured intents and items.
 * All exports return Promises so replacing this stub with a backend API
 * requires editing only this file.
 */

export const COMMAND_SPECS = [
  {
    name: "watched",
    command: "/watched",
    syntax: "/watched <title> [S1] [rating], ...",
    description: "Log movies/shows as watched",
    example: "/watched Dune 2 9/10, Severance S1 10/10",
  },
  {
    name: "watchlist",
    command: "/watchlist",
    syntax: "/watchlist <title>, ...",
    description: "Add movies/shows to watchlist",
    example: "/watchlist Arrival, Arcane",
  },
  {
    name: "rate",
    command: "/rate",
    syntax: "/rate <title> [S1] <rating>, ...",
    description: "Rate watched titles",
    example: "/rate Interstellar 10/10, Severance S1 9.5",
  },
];

const SUPPORTED_COMMAND_NAMES = new Set(COMMAND_SPECS.map((c) => c.name));

/**
 * Normalize a parsed rating into both its original display representation
 * and a 5-star normalized number for 35mm library cards.
 */
function normalizeRating(numericValue, scale, rawToken) {
  if (!Number.isFinite(numericValue) || numericValue <= 0) return null;

  const effectiveScale = scale || 10;
  const clamped = Math.min(numericValue, effectiveScale);

  const ratingFiveStar =
    effectiveScale === 5
      ? Number(clamped.toFixed(1))
      : Number((clamped / 2).toFixed(1));

  const ratingTenPoint =
    effectiveScale === 5
      ? Number((clamped * 2).toFixed(1))
      : Number(clamped.toFixed(1));

  return {
    rating: ratingFiveStar,
    ratingTenPoint,
    ratingScale: effectiveScale,
    ratingRaw: rawToken,
  };
}

/**
 * Parse a single comma-delimited item segment into title, season, and rating.
 */
function parseItemSegment(segment) {
  let working = segment.trim();
  const rawText = working;

  let season = null;
  let seasonLabel = null;

  // Extract season token: S1, S02, Season 1, Season 02
  const seasonMatch = working.match(/\b(?:season\s+|s)(\d{1,2})\b/i);
  if (seasonMatch) {
    season = Number.parseInt(seasonMatch[1], 10);
    seasonLabel = `S${season}`;
    working = working.replace(seasonMatch[0], " ");
  }

  let ratingInfo = null;

  // 1. Explicit fractional rating: e.g. 9/10, 8.5/10, 4/5, 4.5/5
  const fractionMatch = working.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*\/\s*(10|5)(?=\s|$)/i);
  if (fractionMatch) {
    const val = Number.parseFloat(fractionMatch[1]);
    const scale = Number.parseInt(fractionMatch[2], 10);
    const rawToken = `${fractionMatch[1]}/${scale}`;
    ratingInfo = normalizeRating(val, scale, rawToken);
    working = working.replace(fractionMatch[0], " ");
  } else {
    // 2. Explicit decimal rating: e.g. 8.5, 9.2, 4.5 (avoids matching sequel ints like "Dune 2")
    const decimalMatch = working.match(/(?:^|\s)(10\.0|[0-9]\.[0-9])(?=\s|$)/);
    if (decimalMatch) {
      const val = Number.parseFloat(decimalMatch[1]);
      ratingInfo = normalizeRating(val, 10, `${decimalMatch[1]}/10`);
      working = working.replace(decimalMatch[0], " ");
    }
  }

  const title = working
    .replace(/\s+/g, " ")
    .replace(/^[\s\-:]+|[\s\-:]+$/g, "")
    .trim();

  return {
    rawText,
    title,
    season,
    seasonLabel,
    rating: ratingInfo ? ratingInfo.rating : null,
    ratingTenPoint: ratingInfo ? ratingInfo.ratingTenPoint : null,
    ratingRaw: ratingInfo ? ratingInfo.ratingRaw : null,
    ratingScale: ratingInfo ? ratingInfo.ratingScale : null,
  };
}

/**
 * @typedef {Object} ParsedCommandItem
 * @property {string} rawText
 * @property {string} title
 * @property {number|null} season
 * @property {string|null} seasonLabel
 * @property {number|null} rating - Normalized 0-5 star rating for 35mm cards
 * @property {number|null} ratingTenPoint - Normalized 0-10 rating
 * @property {string|null} ratingRaw - Original parsed rating label (e.g. "9/10")
 * @property {number|null} ratingScale
 */

/**
 * @typedef {Object} CommandParseResult
 * @property {boolean} ok
 * @property {'watched'|'watchlist'|'rate'|null} command
 * @property {ParsedCommandItem[]} items
 * @property {string} [error]
 */

/**
 * Parse a Spotlight slash-command string into structured command & items.
 *
 * @param {string} rawInput
 * @returns {Promise<CommandParseResult>}
 */
export async function parseCommand(rawInput) {
  // TODO: Replace this local deterministic parser with the backend LLM endpoint:
  // const response = await fetch('/api/ai/parse-command', {
  //   method: 'POST',
  //   headers: { 'Content-Type': 'application/json' },
  //   body: JSON.stringify({ input: rawInput }),
  // });
  // if (!response.ok) throw new Error('Failed to parse command');
  // return await response.json();

  const trimmed = (rawInput || "").trim();

  if (!trimmed.startsWith("/")) {
    return {
      ok: false,
      command: null,
      items: [],
      error: "Commands must start with /",
    };
  }

  const commandMatch = trimmed.match(/^\/([a-zA-Z]+)(?:\s+([\s\S]*))?$/);
  if (!commandMatch) {
    return {
      ok: false,
      command: null,
      items: [],
      error: "Type a command like /watched, /watchlist, or /rate.",
    };
  }

  const commandName = commandMatch[1].toLowerCase();
  const remainder = (commandMatch[2] || "").trim();

  if (!SUPPORTED_COMMAND_NAMES.has(commandName)) {
    return {
      ok: false,
      command: null,
      items: [],
      error: `Unknown command "/${commandName}". Supported: /watched, /watchlist, /rate.`,
    };
  }

  if (!remainder) {
    return {
      ok: false,
      command: commandName,
      items: [],
      error: `Add at least one title after /${commandName}.`,
    };
  }

  const segments = remainder
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const items = segments
    .map(parseItemSegment)
    .filter((item) => item.title.length > 0);

  if (items.length === 0) {
    return {
      ok: false,
      command: commandName,
      items: [],
      error: "Could not detect any media titles. Separate multiple titles with commas.",
    };
  }

  return {
    ok: true,
    command: commandName,
    items,
  };
}

