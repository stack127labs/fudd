// Time zone helpers built on Intl only. Every boundary is found by searching for
// the first instant whose wall-clock time in the zone reaches the target, so DST
// gaps and overlaps are handled without hand-written offset rules.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    formatterFor(tz);
    return true;
  } catch {
    return false;
  }
}

export interface WallTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Wall-clock parts of an instant in a zone (seconds precision). */
export function wallTimeOf(epochMs: number, tz: string): WallTime {
  const parts = formatterFor(tz).formatToParts(new Date(epochMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  let year = get("year");
  // en-US gives "1 BC" style years for negative dates; not relevant here.
  if (Number.isNaN(year)) year = 0;
  return {
    year,
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

function wallSeconds(w: WallTime): number {
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) / 1000;
}

/**
 * The first instant (epoch ms) at which the wall clock in `tz` shows `target`
 * or later. For a time inside a DST gap this is the moment the clocks jump.
 * For a time that happens twice (DST overlap) this is the first occurrence.
 */
export function zonedToEpoch(target: WallTime, tz: string, millisecond = 0): number {
  const targetSec = wallSeconds(target);
  const wallAt = (sec: number) => wallSeconds(wallTimeOf(sec * 1000, tz));
  // Offsets in effect around the target. Zones change offset at most once in
  // a day around any given moment, so probing a day each side finds both.
  const offsets = [
    ...new Set([targetSec - 86400, targetSec, targetSec + 86400].map((s) => wallAt(s) - s)),
  ];
  const candidates = offsets.map((o) => targetSec - o);
  const exact = candidates.filter((sec) => wallAt(sec) === targetSec);
  if (exact.length > 0) return Math.min(...exact) * 1000 + millisecond;
  // The wall time does not exist (DST gap). Between the candidates the wall
  // clock only moves forward, so a binary search finds the jump.
  let lo = Math.min(...candidates);
  let hi = Math.max(...candidates);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (wallAt(mid) >= targetSec) hi = mid;
    else lo = mid + 1;
  }
  // A time inside a gap maps to the instant the clocks jump; milliseconds are
  // dropped there because that instant has no matching wall time.
  return lo * 1000;
}

export function startOfDay(year: number, month: number, day: number, tz: string): number {
  return zonedToEpoch({ year, month, day, hour: 0, minute: 0, second: 0 }, tz);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface MonthRange {
  month: string; // YYYY-MM
  year: number;
  monthNumber: number;
  start: number; // inclusive epoch ms
  end: number; // exclusive epoch ms
}

export const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function formatMonth(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function currentMonth(nowMs: number, tz: string): string {
  const w = wallTimeOf(nowMs, tz);
  return formatMonth(w.year, w.month);
}

/** `month` must already match MONTH_RE. */
export function monthRange(month: string, tz: string): MonthRange {
  const m = MONTH_RE.exec(month);
  if (!m) throw new Error(`Invalid month ${month}`);
  const year = Number(m[1]);
  const monthNumber = Number(m[2]);
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    month,
    year,
    monthNumber,
    start: startOfDay(year, monthNumber, 1, tz),
    end: startOfDay(nextYear, nextMonth, 1, tz),
  };
}

/**
 * Days counted for a month's average: today's day of month for the current
 * month, the month's length for a past month, 0 for a future month.
 */
export function daysCounted(month: string, nowMs: number, tz: string): number {
  const now = wallTimeOf(nowMs, tz);
  const m = MONTH_RE.exec(month);
  if (!m) throw new Error(`Invalid month ${month}`);
  const year = Number(m[1]);
  const monthNumber = Number(m[2]);
  const cmp = year * 12 + monthNumber - (now.year * 12 + now.month);
  if (cmp === 0) return now.day;
  if (cmp > 0) return 0;
  return daysInMonth(year, monthNumber);
}

/** `2026-12-24 13:10` in the zone. */
export function formatLocal(epochMs: number, tz: string): string {
  const w = wallTimeOf(epochMs, tz);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${String(w.year).padStart(4, "0")}-${p(w.month)}-${p(w.day)} ${p(w.hour)}:${p(w.minute)}`;
}

const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

/**
 * Parse an ISO 8601 date-time. With an offset (or Z) it is an absolute instant.
 * Without one, it is read as wall time in `defaultTz` when given; otherwise it
 * is rejected (returns null). A date with no time needs `allowDateOnly`.
 */
export function parseIsoDateTime(
  input: string,
  opts: { defaultTz?: string; allowDateOnly?: boolean } = {},
): number | null {
  const m = ISO_RE.exec(input.trim());
  if (!m) return null;
  const [, ys, mos, ds, hs, mis, ss, frac, off] = m;
  if (hs === undefined && !opts.allowDateOnly) return null;
  const year = Number(ys);
  const month = Number(mos);
  const day = Number(ds);
  const hour = Number(hs ?? 0);
  const minute = Number(mis ?? 0);
  const second = Number(ss ?? 0);
  const ms = frac ? Math.floor(Number(`0.${frac}`) * 1000) : 0;
  if (year < 1970) return null;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  if (off !== undefined) {
    let offsetMin = 0;
    if (off.toUpperCase() !== "Z") {
      const sign = off.startsWith("-") ? -1 : 1;
      const digits = off.slice(1).replace(":", "");
      const oh = Number(digits.slice(0, 2));
      const om = Number(digits.slice(2) || "0");
      if (oh > 18 || om > 59) return null;
      offsetMin = sign * (oh * 60 + om);
    }
    return Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMin * 60_000;
  }
  if (!opts.defaultTz) return null;
  return zonedToEpoch({ year, month, day, hour, minute, second }, opts.defaultTz, ms);
}

export function toIso(epochMs: number): string {
  return new Date(epochMs).toISOString();
}
