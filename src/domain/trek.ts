// Trek start date and countdown (REQ-016; FR-9.5 to FR-9.8). Pure functions: no React, Next.js, or
// vendor imports (DR-2). The date carries no route, distance, or ascent target (FR-9.8): nothing
// in this file has a place to put one.

const MS_PER_DAY = 86_400_000;

export type TrekDateField = "date";

export type TrekDateParse =
  { ok: true; date: string | null } | { ok: false; errors: { date: "invalid" } };

export type TrekDateFormState =
  | { status: "idle" }
  | { status: "saved"; cleared: boolean }
  | { status: "invalid"; errors: { date: "invalid" } }
  | { status: "forbidden" }
  | { status: "unavailable" };

/** What the home screen shows (FR-9.6). Null when there is no date to count down to (FR-9.7). */
export interface TrekCountdownView {
  date: string;
  /** Whole days from today to the trek start. 0 on the day itself. */
  days: number;
  /** Whole weeks, rounded down. 0 in the last week. */
  weeks: number;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * FR-9.5: reads the date an Organizer typed. An empty value removes the date, which hides the
 * countdown (FR-9.7). Anything else must be a real calendar day as `YYYY-MM-DD`. The
 * specification gives no earliest or latest day, so none is imposed.
 */
export function parseTrekDate(raw: unknown): TrekDateParse {
  if (raw === null || raw === undefined) return { ok: true, date: null };
  if (typeof raw !== "string") return { ok: false, errors: { date: "invalid" } };
  const value = raw.trim();
  if (value === "") return { ok: true, date: null };
  return isCalendarDate(value)
    ? { ok: true, date: value }
    : { ok: false, errors: { date: "invalid" } };
}

/**
 * FR-9.6, FR-9.7: the countdown from `today` (a `YYYY-MM-DD` day) to the stored date. Returns null
 * when there is no valid date or the day has passed, so the home screen shows nothing rather than
 * a negative number.
 */
export function trekCountdown(date: string | null, today: string): TrekCountdownView | null {
  if (date === null || !isCalendarDate(date) || !isCalendarDate(today)) return null;
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / MS_PER_DAY,
  );
  if (days < 0) return null;
  return { date, days, weeks: Math.floor(days / 7) };
}
