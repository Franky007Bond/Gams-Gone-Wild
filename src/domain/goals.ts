// Weekly goal rules (REQ-011; FR-4.15-FR-4.19; SC-002, SC-003). Pure functions with no React,
// Next.js, or vendor types (DR-2, DR-5). Weeks run Monday to Sunday (FR-4.16). The UI renders the
// GoalsView built here and never computes progress or milestones itself.
import { isActivityId } from "./activity";
import { addDays, weekStart, type TrainingSession } from "./training";

export const GOAL_METRICS = ["hours", "ascent", "distance", "sessions"] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export function isGoalMetric(value: unknown): value is GoalMetric {
  return (GOAL_METRICS as readonly unknown[]).includes(value);
}

/** Goal ids are UUIDs; anything else cannot name a goal. */
export const isGoalId = isActivityId;

// Upper bounds the specification leaves silent. They only stop values no member could mean (and
// that would overflow a column), and are PROVISIONAL until the owner decides real limits. Hours
// and distance take one decimal place; ascent and sessions are whole numbers.
export const GOAL_LIMITS: Record<GoalMetric, { max: number; decimals: 0 | 1 }> = {
  hours: { max: 168, decimals: 1 },
  ascent: { max: 50_000, decimals: 0 },
  distance: { max: 9_999.9, decimals: 1 },
  sessions: { max: 100, decimals: 0 },
};

/** 0 = nothing yet, then 50% reached, 100% reached, and above 100% (FR-4.17). */
export type MilestoneLevel = 0 | 1 | 2 | 3;
export type GoalReactionKey = "half" | "reached" | "exceeded";

const REACTION_BY_LEVEL: Record<1 | 2 | 3, GoalReactionKey> = {
  1: "half",
  2: "reached",
  3: "exceeded",
};

/** What a member may set on a goal. No id, owner, or timestamps (SC-002). */
export interface GoalDraft {
  metric: GoalMetric;
  /** Hours, metres, kilometres, or a number of sessions per week, by metric. Always above zero. */
  target: number;
}

export type GoalField = "metric" | "target";
export type GoalFieldError = "required" | "invalid" | "out_of_range";
export type GoalFieldErrors = Partial<Record<GoalField, GoalFieldError>>;
export type ParsedGoal = { ok: true; value: GoalDraft } | { ok: false; errors: GoalFieldErrors };

/** The typed text, handed back so a rejected goal does not wipe the form. */
export type GoalFormValues = Partial<Record<GoalField, string>>;

/** What the goal form shows after a command. Carries no raw rows (SC-003). */
export type GoalFormState =
  | { status: "idle" }
  | { status: "saved"; goal: GoalProgress }
  | { status: "invalid"; errors: GoalFieldErrors; values: GoalFormValues }
  | { status: "unavailable"; values: GoalFormValues };

/** A goal as the domain works with it, independent of the row shape. */
export interface GoalItem {
  id: string;
  metric: GoalMetric;
  target: number;
  paused: boolean;
}

export interface GoalProgress {
  id: string;
  metric: GoalMetric;
  paused: boolean;
  /** The target and this week's value in the metric's display unit (hours, m, km, sessions). */
  target: number;
  current: number;
  /** Whole percent of the target, rounded down so 100 always means reached. May exceed 100. */
  percent: number;
  /** Always 0 while paused: a paused goal produces no reaction (FR-4.18). */
  level: MilestoneLevel;
}

export interface GoalsView {
  /** Monday and Sunday of the current week. */
  weekStart: string;
  weekEnd: string;
  goals: GoalProgress[];
}

/** One reaction moment, returned once with the result that crossed the milestone (FR-4.17). */
export interface GoalReaction {
  goalId: string;
  metric: GoalMetric;
  milestone: GoalReactionKey;
}

const DECIMAL_NUMBER = /^\d{1,6}(?:[.,]\d{1,6})?$/;

function asText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.trim() : null;
}

function isBlank(value: unknown): boolean {
  return (
    value === undefined || value === null || (typeof value === "string" && value.trim() === "")
  );
}

/**
 * Validates the goal input as untrusted data (SC-002). Reads only `metric` and `target`, so a
 * forged `userId`, `paused`, or `role` key has no effect, and a metric outside the four allowed
 * values is refused (FR-4.15).
 */
export function parseGoalInput(input: unknown): ParsedGoal {
  const raw: Record<string, unknown> =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const errors: GoalFieldErrors = {};

  let metric: GoalMetric | undefined;
  if (isBlank(raw.metric)) errors.metric = "required";
  else if (isGoalMetric(raw.metric)) metric = raw.metric;
  else errors.metric = "invalid";

  let target: number | undefined;
  if (isBlank(raw.target)) {
    errors.target = "required";
  } else {
    const text = asText(raw.target);
    if (text === null || !DECIMAL_NUMBER.test(text)) {
      errors.target = "invalid";
    } else if (metric !== undefined) {
      const { max, decimals } = GOAL_LIMITS[metric];
      const number = Number(text.replace(",", "."));
      if (decimals === 0 && !Number.isInteger(number)) {
        errors.target = "invalid";
      } else {
        // One decimal place for hours and distance: extra digits are rounded, not refused.
        const rounded = decimals === 0 ? number : Math.round(number * 10) / 10;
        if (rounded <= 0 || rounded > max) errors.target = "out_of_range";
        else target = rounded;
      }
    }
  }

  if (Object.keys(errors).length > 0 || metric === undefined || target === undefined) {
    return { ok: false, errors };
  }
  return { ok: true, value: { metric, target } };
}

// Progress is compared in whole base units (minutes, tenths of a kilometre, metres, sessions), so
// the 50% and 100% edges never depend on float rounding.
function targetUnits(metric: GoalMetric, target: number): number {
  if (metric === "hours") return Math.round(target * 60);
  if (metric === "distance") return Math.round(target * 10);
  return Math.round(target);
}

function sessionUnits(metric: GoalMetric, session: TrainingSession): number {
  if (metric === "hours") return session.durationMinutes;
  if (metric === "distance") return Math.round((session.distanceKm ?? 0) * 10);
  if (metric === "ascent") return session.elevationGainM ?? 0;
  return 1;
}

function displayValue(metric: GoalMetric, units: number): number {
  if (metric === "hours") return Math.round((units / 60) * 10) / 10;
  if (metric === "distance") return units / 10;
  return units;
}

/** FR-4.17: which milestone a week's progress has reached. */
export function milestoneLevel(currentUnits: number, targetUnitsValue: number): MilestoneLevel {
  if (currentUnits > targetUnitsValue) return 3;
  if (currentUnits >= targetUnitsValue) return 2;
  if (currentUnits * 2 >= targetUnitsValue) return 1;
  return 0;
}

/** FR-4.16: one goal's progress for the Monday-Sunday week that contains `today`. */
export function goalProgress(
  goal: GoalItem,
  sessions: readonly TrainingSession[],
  today: string,
): GoalProgress {
  const start = weekStart(today);
  const end = addDays(start, 6);
  let units = 0;
  for (const session of sessions) {
    if (session.date >= start && session.date <= end) units += sessionUnits(goal.metric, session);
  }
  const needed = targetUnits(goal.metric, goal.target);
  return {
    id: goal.id,
    metric: goal.metric,
    paused: goal.paused,
    target: goal.target,
    current: displayValue(goal.metric, units),
    percent: Math.floor((units * 100) / needed),
    level: goal.paused ? 0 : milestoneLevel(units, needed),
  };
}

/** FR-4.16: the home-screen read model, in a stable metric order. */
export function buildGoalsView(
  goals: readonly GoalItem[],
  sessions: readonly TrainingSession[],
  today: string,
): GoalsView {
  const start = weekStart(today);
  const ordered = [...goals].sort(
    (a, b) => GOAL_METRICS.indexOf(a.metric) - GOAL_METRICS.indexOf(b.metric),
  );
  return {
    weekStart: start,
    weekEnd: addDays(start, 6),
    goals: ordered.map((goal) => goalProgress(goal, sessions, today)),
  };
}

/**
 * AC-02: a milestone is announced once per goal and week. It is announced only when it is higher
 * than the highest one already announced for the same week; a new week starts again from nothing.
 * Falling back (an activity was edited or deleted) never announces and never takes one away.
 */
export function isNewMilestone(
  recorded: { week: string | null; level: number },
  week: string,
  level: MilestoneLevel,
): boolean {
  if (level === 0) return false;
  return recorded.week !== week || level > recorded.level;
}

export function reactionFor(level: 1 | 2 | 3): GoalReactionKey {
  return REACTION_BY_LEVEL[level];
}
