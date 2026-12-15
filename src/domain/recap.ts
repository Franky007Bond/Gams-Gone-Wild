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
