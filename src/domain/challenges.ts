// Group challenge rules (REQ-012; FR-4.20-FR-4.24; SC-002, SC-003). Pure functions with no React,
// Next.js, or vendor types (DR-2, DR-5). One challenge is active at a time; its progress is the
// group's combined total for the metric over the challenge period. No member appears in it.
import { isActivityId } from "./activity";

export const CHALLENGE_METRICS = ["ascent", "time", "distance", "sessions"] as const;
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];

export function isChallengeMetric(value: unknown): value is ChallengeMetric {
  return (CHALLENGE_METRICS as readonly unknown[]).includes(value);
}

/** Challenge ids are UUIDs; anything else cannot name a challenge. */
export const isChallengeId = isActivityId;

/** FR-4.24: "a short history list". PROVISIONAL: the specification gives no number. */
export const CHALLENGE_HISTORY_LIMIT = 5;

// Bounds the specification leaves silent. They only stop values no group could mean (and that
// would overflow the column) and are PROVISIONAL until the owner decides real limits. Time is in
// hours and distance in kilometres, each with one decimal place; ascent (m) and sessions are whole.
export const CHALLENGE_LIMITS: Record<ChallengeMetric, { max: number; decimals: 0 | 1 }> = {
  ascent: { max: 1_000_000, decimals: 0 },
  time: { max: 10_000, decimals: 1 },
  distance: { max: 100_000, decimals: 1 },
  sessions: { max: 100_000, decimals: 0 },
};
/** PROVISIONAL longest period, in days. */
export const CHALLENGE_MAX_PERIOD_DAYS = 366;

/** What an Organizer may set on a challenge. No id, status, creator, or timestamps (SC-002). */
export interface ChallengeDraft {
  metric: ChallengeMetric;
  target: number;
  periodStart: string;
  periodEnd: string;
}

export type ChallengeField = "metric" | "target" | "periodStart" | "periodEnd";
export type ChallengeFieldError = "required" | "invalid" | "out_of_range";
export type ChallengeFieldErrors = Partial<Record<ChallengeField, ChallengeFieldError>>;
export type ParsedChallenge =
  { ok: true; value: ChallengeDraft } | { ok: false; errors: ChallengeFieldErrors };

/** The typed text, handed back so a rejected challenge does not wipe the form. */
export type ChallengeFormValues = Partial<Record<ChallengeField, string>>;

export type ChallengeFormState =
  | { status: "idle" }
  | { status: "saved"; challenge: ChallengeView }
  | { status: "invalid"; errors: ChallengeFieldErrors; values: ChallengeFormValues }
  | { status: "forbidden"; values: ChallengeFormValues }
  | { status: "unavailable"; values: ChallengeFormValues };

/** The group's combined totals over a period, as the aggregate returns them. */
export interface GroupPeriodTotals {
  sessions: number;
  minutes: number;
  ascentM: number;
  distanceKm: number;
}

/** A challenge as the domain works with it, independent of the row shape. */
export interface ChallengeItem {
  id: string;
  metric: ChallengeMetric;
  target: number;
  periodStart: string;
  periodEnd: string;
  status: "active" | "ended";
  /** Set once, the first time the group reached the target. It is never cleared. */
  targetReachedAt: string | null;
  endedAt: string | null;
}

export interface ChallengeView {
  id: string;
  metric: ChallengeMetric;
  /** Display unit by metric: m, hours, km, sessions. */
  target: number;
  current: number;
  /** Whole percent of the target, rounded down so 100 always means reached. May exceed 100. */
  percent: number;
  reached: boolean;
  periodStart: string;
  periodEnd: string;
  /** The period has passed. The challenge stays until an Organizer ends or replaces it. */
  periodOver: boolean;
  status: "active" | "ended";
}

export interface ChallengesView {
  active: ChallengeView | null;
  /** Ended challenges, newest first, at most CHALLENGE_HISTORY_LIMIT. */
  history: ChallengeView[];
}

const DECIMAL_NUMBER = /^\d{1,7}(?:[.,]\d{1,6})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isBlank(value: unknown): boolean {
  return (
    value === undefined || value === null || (typeof value === "string" && value.trim() === "")
  );
}

function asText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.trim() : null;
}

/** A real calendar date in YYYY-MM-DD form (2027-02-30 is refused). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * FR-4.20: validates the challenge input as untrusted data (SC-002). Reads only `metric`,
 * `target`, `periodStart`, and `periodEnd`, so a forged `status`, `id`, or `createdBy` key has no
 * effect. A target and period are valid when the metric is one of the four, the target is above
 * zero and within the limits, both dates are real, the period does not end before it starts or
 * before `today`, and it is not longer than the maximum.
 */
export function parseChallengeInput(input: unknown, today: string): ParsedChallenge {
  const raw: Record<string, unknown> =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const errors: ChallengeFieldErrors = {};

  let metric: ChallengeMetric | undefined;
  if (isBlank(raw.metric)) errors.metric = "required";
  else if (isChallengeMetric(raw.metric)) metric = raw.metric;
  else errors.metric = "invalid";

  let target: number | undefined;
  if (isBlank(raw.target)) {
    errors.target = "required";
  } else {
    const text = asText(raw.target);
    if (text === null || !DECIMAL_NUMBER.test(text)) {
      errors.target = "invalid";
    } else if (metric !== undefined) {
      const { max, decimals } = CHALLENGE_LIMITS[metric];
      const number = Number(text.replace(",", "."));
      if (decimals === 0 && !Number.isInteger(number)) {
        errors.target = "invalid";
      } else {
        const rounded = decimals === 0 ? number : Math.round(number * 10) / 10;
        if (rounded <= 0 || rounded > max) errors.target = "out_of_range";
        else target = rounded;
      }
    }
  }

  let periodStart: string | undefined;
  if (isBlank(raw.periodStart)) errors.periodStart = "required";
  else if (!isCalendarDate(asText(raw.periodStart))) errors.periodStart = "invalid";
  else periodStart = asText(raw.periodStart) as string;

  let periodEnd: string | undefined;
  if (isBlank(raw.periodEnd)) errors.periodEnd = "required";
  else if (!isCalendarDate(asText(raw.periodEnd))) errors.periodEnd = "invalid";
  else periodEnd = asText(raw.periodEnd) as string;

  if (periodStart !== undefined && periodEnd !== undefined) {
    if (
      periodEnd < periodStart ||
      periodEnd < today ||
      daysBetween(periodStart, periodEnd) + 1 > CHALLENGE_MAX_PERIOD_DAYS
    ) {
      errors.periodEnd = "out_of_range";
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    metric === undefined ||
    target === undefined ||
    periodStart === undefined ||
    periodEnd === undefined
  ) {
    return { ok: false, errors };
  }
  return { ok: true, value: { metric, target, periodStart, periodEnd } };
}

// Compared in whole base units (minutes, tenths of a kilometre, metres, sessions), so the
// "reached" edge never depends on float rounding.
function targetUnits(metric: ChallengeMetric, target: number): number {
  if (metric === "time") return Math.round(target * 60);
  if (metric === "distance") return Math.round(target * 10);
  return Math.round(target);
}

function currentUnits(metric: ChallengeMetric, totals: GroupPeriodTotals): number {
  if (metric === "time") return totals.minutes;
  if (metric === "distance") return Math.round(totals.distanceKm * 10);
  if (metric === "ascent") return totals.ascentM;
  return totals.sessions;
}

function displayValue(metric: ChallengeMetric, units: number): number {
  if (metric === "time") return Math.round((units / 60) * 10) / 10;
  if (metric === "distance") return units / 10;
  return units;
}

/** FR-4.22: true when the group's combined total for the period has reached the target. */
export function targetReached(challenge: ChallengeItem, totals: GroupPeriodTotals): boolean {
  return currentUnits(challenge.metric, totals) >= targetUnits(challenge.metric, challenge.target);
}

/** FR-4.21: the shared progress of one challenge. */
export function challengeProgress(
  challenge: ChallengeItem,
  totals: GroupPeriodTotals,
  today: string,
): ChallengeView {
  const units = currentUnits(challenge.metric, totals);
  const needed = targetUnits(challenge.metric, challenge.target);
  return {
    id: challenge.id,
    metric: challenge.metric,
    target: challenge.target,
    current: displayValue(challenge.metric, units),
    percent: Math.floor((units * 100) / needed),
    // Reaching the target is permanent: later edits or deletions never take it away (FR-5.3).
    reached: challenge.targetReachedAt !== null || units >= needed,
    periodStart: challenge.periodStart,
    periodEnd: challenge.periodEnd,
    periodOver: challenge.periodEnd < today,
    status: challenge.status,
  };
}

/** FR-4.24: the newest ended challenges, at most CHALLENGE_HISTORY_LIMIT. */
export function recentEnded<T extends { endedAt: string | null }>(items: readonly T[]): T[] {
  return [...items]
    .filter((item) => item.endedAt !== null)
    .sort((a, b) => (b.endedAt as string).localeCompare(a.endedAt as string))
    .slice(0, CHALLENGE_HISTORY_LIMIT);
}
