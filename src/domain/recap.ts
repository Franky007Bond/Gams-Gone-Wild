// Weekly recap rules (REQ-021; FR-9.3). Pure: one member's own sessions in, one week in numbers
// and a nudge key out. Nothing here knows about email, Supabase, or React.
import {
  addDays,
  summarizeLoad,
  sumTotals,
  weekStart,
  type LoadLabel,
  type Totals,
  type TrainingSession,
} from "./training";

/** Which friendly nudge for the coming week fits this week (FR-9.3, FR-12.2: never shaming). */
export type NudgeKey = "quiet_week" | "first_week" | "light" | "steady" | "strong";

export interface RecapWeek {
  /** Monday of the recapped week, YYYY-MM-DD. */
  weekStart: string;
  /** Sunday of the recapped week, YYYY-MM-DD. */
  weekEnd: string;
  totals: Totals;
  nudge: NudgeKey;
}

/**
 * FR-9.3: the member's Monday-to-Sunday week that contains `today`, in numbers. Only the sessions
 * passed in are read, so a recap can only ever show the member whose sessions they are (AC-04).
 */
export function buildRecapWeek(sessions: readonly TrainingSession[], today: string): RecapWeek {
  const start = weekStart(today);
  const end = addDays(start, 6);
  const totals = sumTotals(sessions.filter((s) => s.date >= start && s.date <= end));
  const load = summarizeLoad(sessions, today);
  return { weekStart: start, weekEnd: end, totals, nudge: nudgeFor(totals, load.label) };
}

function nudgeFor(totals: Totals, label: LoadLabel | null): NudgeKey {
  if (totals.sessions === 0) return "quiet_week";
  return label ?? "first_week";
}

/** The ISO 8601 year and week number a recap belongs to (SC-014: one email per member per week). */
export interface IsoWeek {
  year: number;
  week: number;
}

/**
 * The ISO week of a Monday-to-Sunday recap week. ISO weeks belong to the year that holds their
 * Thursday, so the last days of December can be week 1 of the next year and the first days of
 * January can be week 52 or 53 of the last. `weekStart` is the Monday, YYYY-MM-DD.
 */
export function isoWeekOf(weekStartDate: string): IsoWeek {
  const thursday = addDays(weekStartDate, 3);
  const year = Number(thursday.slice(0, 4));
  const dayOfYear = Math.round(
    (Date.parse(`${thursday}T00:00:00Z`) - Date.parse(`${year}-01-01T00:00:00Z`)) / 86_400_000,
  );
  return { year, week: Math.floor(dayOfYear / 7) + 1 };
}

/**
 * The provider idempotency key for one member's recap of one ISO week (SC-014). The same member
 * and week always give the same key, so a repeated send is a no-op at the provider; it holds the
 * member's id and the week and nothing else.
 */
export function recapIdempotencyKey(userId: string, iso: IsoWeek): string {
  return `weekly-recap/${iso.year}-W${String(iso.week).padStart(2, "0")}/${userId}`;
}
