// Training analysis rules (REQ-010; FR-4.1-FR-4.14). Pure functions with no React, Next.js, or
// vendor types (DR-2, DR-5). The UI never computes totals, load, or trend classes itself: it
// renders the AnalysisView built here (ARCHITECTURE: Application API).
import type { ActivityType } from "./activity-types";
import type { OwnActivityView } from "./views";

// Launch values (FR-4.7, FR-4.9). Post-launch tuning (OQ-2, DEC-004) is a change to these
// constants only, so every rule below reads them from here.
export const BASELINE_WEEKS = 4;
export const LIGHT_BELOW_PERCENT = 75;
export const STRONG_ABOVE_PERCENT = 125;
export const TREND_GENTLE_ABOVE_PERCENT = 30;
export const TREND_STRONG_ABOVE_PERCENT = 50;

/**
 * Fewest members whose week must feed a group average before it is shown. With fewer, the
 * average would reveal one or two individuals (FR-4.12). PROVISIONAL: the specification does not
 * state a minimum; 3 mirrors the small-count rule of SC-019. Keep in step with
 * `private.group_weekly_averages` in the database migration, which applies the same minimum.
 */
export const GROUP_AVERAGE_MIN_MEMBERS = 3;

export const ANALYSIS_RANGES = ["7d", "4w", "all"] as const;
export type AnalysisRange = (typeof ANALYSIS_RANGES)[number];
export const DEFAULT_RANGE: AnalysisRange = "7d";

/** Anything that is not a known range falls back to the default (untrusted query value). */
export function parseRange(value: unknown): AnalysisRange {
  const first = Array.isArray(value) ? value[0] : value;
  return (ANALYSIS_RANGES as readonly unknown[]).includes(first)
    ? (first as AnalysisRange)
    : DEFAULT_RANGE;
}

/** The part of an activity the analysis needs. */
export type TrainingSession = Pick<
  OwnActivityView,
  | "date"
  | "type"
  | "durationMinutes"
  | "distanceKm"
  | "elevationGainM"
  | "effortForLoad"
  | "effortEstimated"
>;

export type LoadLabel = "light" | "steady" | "strong";
export type TrendHint = "none" | "gentle" | "strong";
export type AstroCommentKey = "first_week" | "light" | "steady" | "strong";
export type EmptyReason = "no_activities" | "none_in_range";

export interface Totals {
  sessions: number;
  minutes: number;
  distanceKm: number;
  ascentM: number;
}

export interface Bucket {
  /** First day of the bucket (the day itself, or the Monday of the week), YYYY-MM-DD. */
  start: string;
  minutes: number;
  distanceKm: number;
  ascentM: number;
}

export interface TypeShare {
  type: ActivityType;
  minutes: number;
  /** Whole percent of training time in the range. */
  percent: number;
}

export interface LoadSummary {
  /** Monday of the current week. */
  weekStart: string;
  currentLoad: number;
  /** Average weekly load of the previous weeks used, or null with no previous week (FR-4.7). */
  baselineLoad: number | null;
  /** How many of the previous four weeks were available, 0-4. */
  weeksUsed: number;
  /** Current load as a whole percent of the baseline, or null without a baseline. */
  percentOfBaseline: number | null;
  /** Null with no baseline: no label, and the first-week message instead (FR-4.7). */
  label: LoadLabel | null;
  trend: TrendHint;
  /** True when any session behind these numbers uses the default effort (FR-2.16). */
  estimated: boolean;
}

/** The group's average for one calendar week. Averages only; never individuals (FR-4.12). */
export interface GroupWeekAverage {
  weekStart: string;
  minutes: number;
  distanceKm: number;
  ascentM: number;
  load: number;
}

export interface ComparisonWeek {
  weekStart: string;
  own: { minutes: number; distanceKm: number; ascentM: number; load: number };
  /** Null when the group had too few active members that week to show an average safely. */
  group: { minutes: number; distanceKm: number; ascentM: number; load: number } | null;
}

export interface ComparisonView {
  weeks: ComparisonWeek[];
  /** False when no week in the range has a shareable group average. */
  available: boolean;
}

export interface AnalysisView {
  range: AnalysisRange;
  from: string;
  to: string;
  /** The day the view was built for, so labels can end at today instead of the end of the week. */
  today: string;
  /** Null when there is data in the range. */
  empty: EmptyReason | null;
  totals: Totals;
  bars: { kind: "daily" | "weekly"; buckets: Bucket[] };
  shares: TypeShare[];
  load: LoadSummary;
  comment: AstroCommentKey;
  /** Present only when the member turned the comparison on. */
  comparison: ComparisonView | null;
}

const MS_PER_DAY = 86_400_000;

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The Monday of the week that contains the date (weeks run Monday to Sunday, FR-4.16). */
export function weekStart(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((day + 6) % 7));
}

/** FR-4.5: one session's load is its minutes times its effort (entered, or 5 when missing). */
export function sessionLoad(session: Pick<TrainingSession, "durationMinutes" | "effortForLoad">) {
  return session.durationMinutes * session.effortForLoad;
}

/** FR-4.6: a week's load is the sum of its sessions. `start` is that week's Monday. */
export function weekLoad(sessions: readonly TrainingSession[], start: string): number {
  const end = addDays(start, 6);
  let total = 0;
  for (const session of sessions) {
    if (session.date >= start && session.date <= end) total += sessionLoad(session);
  }
  return total;
}

/** FR-4.7: light below 75% of the baseline, strong above 125%, steady in between. */
export function classifyLoad(current: number, baseline: number): LoadLabel {
  // Integer cross-multiplication, so the 75% and 125% edges do not depend on float rounding.
  if (current * 100 < baseline * LIGHT_BELOW_PERCENT) return "light";
  if (current * 100 > baseline * STRONG_ABOVE_PERCENT) return "strong";
  return "steady";
}

/** FR-4.9: gentle above a 30% rise, strong above 50%. A decline is never a hint (FR-4.10). */
export function classifyTrend(current: number, baseline: number): TrendHint {
  if (current * 100 > baseline * (100 + TREND_STRONG_ABOVE_PERCENT)) return "strong";
  if (current * 100 > baseline * (100 + TREND_GENTLE_ABOVE_PERCENT)) return "gentle";
  return "none";
}

/**
 * FR-4.7, FR-4.8: this week's load against the average of the previous four weeks. Only weeks
 * from the member's first session onward count, so a new member is compared with the weeks they
 * have (fewer than four), and with none gets no label (first week). Empty weeks after the first
 * session count as zero: a rest week is part of the member's pattern.
 */
export function summarizeLoad(sessions: readonly TrainingSession[], today: string): LoadSummary {
  const currentStart = weekStart(today);
  const currentLoad = weekLoad(sessions, currentStart);

  let firstDate: string | null = null;
  for (const session of sessions) {
    if (firstDate === null || session.date < firstDate) firstDate = session.date;
  }

  let weeksUsed = 0;
  if (firstDate !== null) {
    const weeksSinceFirst = Math.round(
      (Date.parse(`${currentStart}T00:00:00Z`) - Date.parse(`${weekStart(firstDate)}T00:00:00Z`)) /
        (7 * MS_PER_DAY),
    );
    weeksUsed = Math.max(0, Math.min(BASELINE_WEEKS, weeksSinceFirst));
  }

  let baselineLoad: number | null = null;
  let estimatedSessions = sessions.some(
    (s) => s.effortEstimated && s.date >= currentStart && s.date <= addDays(currentStart, 6),
  );
  if (weeksUsed > 0) {
    let sum = 0;
    for (let i = 1; i <= weeksUsed; i += 1) {
      const start = addDays(currentStart, -7 * i);
      sum += weekLoad(sessions, start);
      if (
        sessions.some((s) => s.effortEstimated && s.date >= start && s.date <= addDays(start, 6))
      ) {
        estimatedSessions = true;
      }
    }
    baselineLoad = sum / weeksUsed;
  }

  // A zero baseline cannot be compared against; treat it like having no previous weeks.
  if (baselineLoad === null || baselineLoad <= 0) {
    return {
      weekStart: currentStart,
      currentLoad,
      baselineLoad: null,
      weeksUsed,
      percentOfBaseline: null,
      label: null,
      trend: "none",
      estimated: estimatedSessions,
    };
  }

  return {
    weekStart: currentStart,
    currentLoad,
    baselineLoad,
    weeksUsed,
    percentOfBaseline: Math.round((currentLoad / baselineLoad) * 100),
    label: classifyLoad(currentLoad, baselineLoad),
    trend: classifyTrend(currentLoad, baselineLoad),
    estimated: estimatedSessions,
  };
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

export function sumTotals(sessions: readonly TrainingSession[]): Totals {
  let minutes = 0;
  let distance = 0;
  let ascent = 0;
  for (const session of sessions) {
    minutes += session.durationMinutes;
    distance += session.distanceKm ?? 0;
    ascent += session.elevationGainM ?? 0;
  }
  return { sessions: sessions.length, minutes, distanceKm: roundOne(distance), ascentM: ascent };
}

function bucketFor(sessions: readonly TrainingSession[], start: string, end: string): Bucket {
  const totals = sumTotals(sessions.filter((s) => s.date >= start && s.date <= end));
  return {
    start,
    minutes: totals.minutes,
    distanceKm: totals.distanceKm,
    ascentM: totals.ascentM,
  };
}

/** The first and last day of a range. "Since the start" begins at the member's first session. */
export function rangeBounds(
  range: AnalysisRange,
  sessions: readonly TrainingSession[],
  today: string,
): { from: string; to: string } {
  const currentWeek = weekStart(today);
  if (range === "7d") return { from: addDays(today, -6), to: today };
  if (range === "4w") return { from: addDays(currentWeek, -7 * 3), to: addDays(currentWeek, 6) };
  let first = today;
  for (const session of sessions) if (session.date < first) first = session.date;
  return { from: first, to: addDays(currentWeek, 6) };
}

function weekStartsBetween(from: string, to: string): string[] {
  const starts: string[] = [];
  for (let day = weekStart(from); day <= to; day = addDays(day, 7)) starts.push(day);
  return starts;
}

/** FR-4.4: each activity type's share of training time in the range, largest first. */
export function activityShares(sessions: readonly TrainingSession[]): TypeShare[] {
  const byType = new Map<ActivityType, number>();
  let total = 0;
  for (const session of sessions) {
    byType.set(session.type, (byType.get(session.type) ?? 0) + session.durationMinutes);
    total += session.durationMinutes;
  }
  if (total === 0) return [];
  return [...byType.entries()]
    .map(([type, minutes]) => ({ type, minutes, percent: Math.round((minutes / total) * 100) }))
    .sort((a, b) => b.minutes - a.minutes || a.type.localeCompare(b.type));
}

/**
 * FR-4.12: the member's weekly totals next to the group average, for each week the range
 * touches. The group side holds averages only, and is null for a week with too few members.
 */
export function buildComparison(
  sessions: readonly TrainingSession[],
  weeks: readonly string[],
  groupAverages: readonly GroupWeekAverage[],
): ComparisonView {
  const byWeek = new Map(groupAverages.map((row) => [row.weekStart, row]));
  const rows: ComparisonWeek[] = weeks.map((start) => {
    const own = bucketFor(sessions, start, addDays(start, 6));
    const group = byWeek.get(start);
    return {
      weekStart: start,
      own: {
        minutes: own.minutes,
        distanceKm: own.distanceKm,
        ascentM: own.ascentM,
        load: weekLoad(sessions, start),
      },
      group: group
        ? {
            minutes: group.minutes,
            distanceKm: group.distanceKm,
            ascentM: group.ascentM,
            load: group.load,
          }
        : null,
    };
  });
  return { weeks: rows, available: rows.some((row) => row.group !== null) };
}

/** The calendar weeks (Mondays) a range touches, which the comparison is shown for. */
export function comparisonWeeks(
  range: AnalysisRange,
  sessions: readonly TrainingSession[],
  today: string,
): string[] {
  const { from, to } = rangeBounds(range, sessions, today);
  return weekStartsBetween(from, to);
}

function commentFor(load: LoadSummary): AstroCommentKey {
  return load.label ?? "first_week";
}

/**
 * FR-4.1-FR-4.14: everything the analysis screen shows, from the member's own sessions.
 * `groupAverages` is null unless the member turned the comparison on (FR-4.12).
 */
export function buildAnalysis(input: {
  sessions: readonly TrainingSession[];
  range: AnalysisRange;
  today: string;
  groupAverages: readonly GroupWeekAverage[] | null;
}): AnalysisView {
  const { sessions, range, today, groupAverages } = input;
  const { from, to } = rangeBounds(range, sessions, today);
  const inRange = sessions.filter((s) => s.date >= from && s.date <= to);
  const load = summarizeLoad(sessions, today);

  let buckets: Bucket[];
  if (range === "7d") {
    buckets = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      buckets.push(bucketFor(inRange, day, day));
    }
  } else {
    buckets = weekStartsBetween(from, to).map((start) =>
      bucketFor(inRange, start, addDays(start, 6)),
    );
  }

  let empty: EmptyReason | null = null;
  if (inRange.length === 0) empty = sessions.length === 0 ? "no_activities" : "none_in_range";

  return {
    range,
    from,
    to,
    today,
    empty,
    totals: sumTotals(inRange),
    bars: { kind: range === "7d" ? "daily" : "weekly", buckets },
    shares: activityShares(inRange),
    load,
    comment: commentFor(load),
    comparison: groupAverages
      ? buildComparison(sessions, comparisonWeeks(range, sessions, today), groupAverages)
      : null,
  };
}
