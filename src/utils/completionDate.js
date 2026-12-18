/**
 * Flexible completion date utilities for 35mm ('day' | 'month' | 'year' precision).
 * Uses string-based YYYY-MM-DD parsing to prevent UTC-to-local off-by-one shifts.
 */

import { toDbStatus } from "./mediaStatus";

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Returns today's local calendar date as YYYY-MM-DD.
 */
export function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Extracts { year, month (1-12), day } from YYYY-MM-DD or ISO timestamp without timezone drift.
 */
export function parseDateParts(dateValue) {
  if (!dateValue) return null;
  if (dateValue instanceof Date) {
    if (isNaN(dateValue.getTime())) return null;
    return {
      year: dateValue.getFullYear(),
      month: dateValue.getMonth() + 1,
      day: dateValue.getDate(),
    };
  }
  const str = String(dateValue).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return {
      year: parseInt(match[1], 10),
      month: parseInt(match[2], 10),
      day: parseInt(match[3], 10),
    };
  }
  const ymMatch = str.match(/^(\d{4})-(\d{2})$/);
  if (ymMatch) {
    return {
      year: parseInt(ymMatch[1], 10),
      month: parseInt(ymMatch[2], 10),
      day: 1,
    };
  }
  const yMatch = str.match(/^(\d{4})$/);
  if (yMatch) {
    return {
      year: parseInt(yMatch[1], 10),
      month: 1,
      day: 1,
    };
  }
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth() + 1,
    day: parsed.getDate(),
  };
}

/** The calendar period a finished library entry can contribute to Wrap. */
export function getWrapDate(item) {
  if (toDbStatus(item.status) !== "Completed") return null;
  const parts = parseDateParts(item.completedAt);
  if (!parts) return null;
  const yearOnly = item.completedPrecision === "year" ||
    (!item.completedPrecision && /^\d{4}$/.test(String(item.completedAt)));
  return { ...parts, month: yearOnly ? null : parts.month };
}

/**
 * Normalizes a completion date according to precision:
 * - 'day' -> YYYY-MM-DD
 * - 'month' -> YYYY-MM-01
 * - 'year' -> YYYY-01-01
 */
export function normalizeCompletedDate(dateValue, precision = "day") {
  if (!dateValue) {
    return { completedAt: null, completedPrecision: null };
  }
  const parts = parseDateParts(dateValue);
  if (!parts) {
    return { completedAt: null, completedPrecision: null };
  }
  const safePrecision =
    precision === "month" || precision === "year" ? precision : "day";
  const yyyy = String(parts.year).padStart(4, "0");
  const mm = String(Math.min(12, Math.max(1, parts.month))).padStart(2, "0");
  const dd = String(Math.min(31, Math.max(1, parts.day))).padStart(2, "0");

  if (safePrecision === "year") {
    return { completedAt: `${yyyy}-01-01`, completedPrecision: "year" };
  }
  if (safePrecision === "month") {
    return { completedAt: `${yyyy}-${mm}-01`, completedPrecision: "month" };
  }
  return { completedAt: `${yyyy}-${mm}-${dd}`, completedPrecision: "day" };
}

/**
 * Formats a completion date cleanly matching its precision:
 * - 'day'   -> "Nov 25, 2026"
 * - 'month' -> "Oct 2026"
 * - 'year'  -> "2024"
 */
export function formatCompletedDate(dateValue, precision = "day") {
  if (!dateValue) return "";
  const parts = parseDateParts(dateValue);
  if (!parts) return "";

  if (precision === "year") {
    return String(parts.year);
  }
  const monthLabel = MONTH_SHORT[parts.month - 1] || "Jan";
  if (precision === "month") {
    return `${monthLabel} ${parts.year}`;
  }
  return `${monthLabel} ${parts.day}, ${parts.year}`;
}

export { MONTH_SHORT };
