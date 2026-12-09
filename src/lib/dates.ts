/**
 * Business-day helpers. The salon runs on Pakistan time (UTC+5, no daylight
 * saving), so a business day is 00:00–24:00 Asia/Karachi.
 */

export const PK_TZ = "Asia/Karachi";
const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type Period = "daily" | "weekly" | "monthly" | "yearly" | "custom";
export const PERIODS: Period[] = ["daily", "weekly", "monthly", "yearly", "custom"];

/** "YYYY-MM-DD" of an instant in Pakistan time. */
export function pkDateString(d: Date = new Date()): string {
  return d.toLocaleDateString("en-CA", { timeZone: PK_TZ });
}

export function isDateString(s: string | undefined | null): s is string {
  if (!s || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Instant at which the given Pakistan calendar day starts. */
export function pkDayStart(date: string): Date {
  return new Date(`${date}T00:00:00+05:00`);
}

/** Calendar arithmetic on "YYYY-MM-DD" strings. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function addMonths(date: string, months: number): string {
  const [y, m] = date.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 10);
}

/** The date stored in a @db.Date column for a Pakistan business day. */
export function businessDateValue(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function formatDay(date: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
}

export function formatPkDateTime(d: Date): string {
  return d.toLocaleString("en-GB", { timeZone: PK_TZ, dateStyle: "short", timeStyle: "short" });
}

export function formatPkTime(d: Date): string {
  return d.toLocaleTimeString("en-GB", { timeZone: PK_TZ, hour: "2-digit", minute: "2-digit", hour12: true });
}

/** "HH:mm" (24h) of an instant in Pakistan time. */
export function pkTimeValue(d: Date): string {
  return d.toLocaleTimeString("en-GB", { timeZone: PK_TZ, hour: "2-digit", minute: "2-digit", hour12: false });
}

export interface ReportRange {
  period: Period;
  /** First business day (inclusive), "YYYY-MM-DD". */
  from: string;
  /** Last business day (inclusive), "YYYY-MM-DD". */
  to: string;
  /** Query bounds: createdAt >= start AND createdAt < end. */
  start: Date;
  end: Date;
  label: string;
  /** Anchor dates for the previous / next period (null for custom ranges). */
  prev: string | null;
  next: string | null;
}

/**
 * Resolve the reporting window from URL parameters.
 * Weeks run Monday–Sunday. Invalid input falls back to today.
 */
export function resolveRange(params: { period?: string; date?: string; from?: string; to?: string }): ReportRange {
  const today = pkDateString();
  const period: Period = PERIODS.includes(params.period as Period) ? (params.period as Period) : "daily";
  const anchor = isDateString(params.date) ? params.date : today;
  const [y, m] = anchor.split("-").map(Number);

  let from = anchor;
  let to = anchor;
  let label = formatDay(anchor, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  let prev: string | null = addDays(anchor, -1);
  let next: string | null = addDays(anchor, 1);

  if (period === "weekly") {
    const dow = (new Date(`${anchor}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    from = addDays(anchor, -dow);
    to = addDays(from, 6);
    label = `Week of ${formatDay(from, { day: "numeric", month: "short" })} – ${formatDay(to)}`;
    prev = addDays(from, -7);
    next = addDays(from, 7);
  } else if (period === "monthly") {
    from = `${anchor.slice(0, 7)}-01`;
    to = addDays(addMonths(from, 1), -1);
    label = formatDay(from, { month: "long", year: "numeric" });
    prev = addMonths(from, -1);
    next = addMonths(from, 1);
  } else if (period === "yearly") {
    from = `${y}-01-01`;
    to = `${y}-12-31`;
    label = `Year ${y}`;
    prev = `${y - 1}-${String(m).padStart(2, "0")}-01`;
    next = `${y + 1}-${String(m).padStart(2, "0")}-01`;
  } else if (period === "custom") {
    from = isDateString(params.from) ? params.from : `${today.slice(0, 7)}-01`;
    to = isDateString(params.to) ? params.to : today;
    if (to < from) [from, to] = [to, from];
    label = `${formatDay(from)} – ${formatDay(to)}`;
    prev = null;
    next = null;
  }

  return { period, from, to, start: pkDayStart(from), end: pkDayStart(addDays(to, 1)), label, prev, next };
}

/** Query string for a report URL that reproduces this range. */
export function rangeQuery(r: Pick<ReportRange, "period" | "from" | "to">): string {
  return r.period === "custom"
    ? `period=custom&from=${r.from}&to=${r.to}`
    : `period=${r.period}&date=${r.from}`;
}

/** PRA deposit due date: the 15th of the month after the period ends. */
export function praDueDate(to: string): string {
  return `${addMonths(to, 1).slice(0, 7)}-15`;
}
