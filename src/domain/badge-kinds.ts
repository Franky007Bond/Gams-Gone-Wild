// Badge criterion kinds and their value limits (REQ-012, REQ-025; FR-5.7-FR-5.13; SC-016). Kept in a
// module with no relative-import chain beyond activity-types, so the seed contract (run directly by
// Node, domain/seed.ts) and the badge engine check catalogue values with the same table.
import { ACTIVITY_TYPES } from "./activity-types.ts";

export const BADGE_FAMILIES = [
  "consistency",
  "climbing",
  "distance_time",
  "variety",
  "one_off",
  "group",
] as const;
export type BadgeFamily = (typeof BADGE_FAMILIES)[number];

/** FR-5.13 Smart Rester: the week also needs at least this many days without a session. */
export const REST_MIN_DAYS = 2;

interface KindSpec {
  scope: "member" | "group";
  /** Null: the criterion needs no threshold and ignores any stored value. */
  threshold: { max: number; integer: boolean } | null;
}

const count = (max: number): KindSpec["threshold"] => ({ max, integer: true });
const amount = (max: number): KindSpec["threshold"] => ({ max, integer: false });

/** The closed set of criteria a catalogue row may name. Anything else is ignored. */
const KINDS = {
  // Consistency (FR-5.7)
  sessions_total: { scope: "member", threshold: count(100_000) },
  sessions_in_week: { scope: "member", threshold: count(50) },
  weekly_streak: { scope: "member", threshold: count(520) },
  welcome_back: { scope: "member", threshold: count(3650) },
  // Climbing, distance, time (FR-5.8, FR-5.9)
  ascent_total: { scope: "member", threshold: amount(1_000_000) },
  distance_total: { scope: "member", threshold: amount(1_000_000) },
  hours_total: { scope: "member", threshold: amount(100_000) },
  // Variety (FR-5.10)
  activity_types: { scope: "member", threshold: count(ACTIVITY_TYPES.length) },
  // One-offs (FR-5.11)
  first_import: { scope: "member", threshold: null },
  weekend_week: { scope: "member", threshold: null },
  smart_rest: { scope: "member", threshold: count(7 - REST_MIN_DAYS) },
  cheers_given: { scope: "member", threshold: count(100_000) },
  favorites_saved: { scope: "member", threshold: count(100_000) },
  suggestion_approved: { scope: "member", threshold: count(100_000) },
  comeback: { scope: "member", threshold: null },
  // Group (FR-5.12)
  group_ascent_total: { scope: "group", threshold: amount(10_000_000) },
  group_hours_total: { scope: "group", threshold: amount(1_000_000) },
  everyone_active: { scope: "group", threshold: null },
  challenge_completed: { scope: "group", threshold: null },
} as const satisfies Record<string, KindSpec>;

export type CriterionKind = keyof typeof KINDS;
export const CRITERION_KINDS = Object.keys(KINDS) as CriterionKind[];

export function isCriterionKind(value: unknown): value is CriterionKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(KINDS, value);
}

export function isBadgeFamily(value: unknown): value is BadgeFamily {
  return typeof value === "string" && (BADGE_FAMILIES as readonly string[]).includes(value);
}

/** True when a criterion's scope fits the family: group criteria only in the group family. */
export function isFamilyForKind(kind: CriterionKind, family: BadgeFamily): boolean {
  return (KINDS[kind].scope === "group") === (family === "group");
}

/**
 * SC-016: the threshold a catalogue row may carry for a criterion. A number for kinds that need
 * one (positive, finite, whole where it must be, within the kind's maximum), null for kinds that
 * need none (any stored value is ignored), and undefined when the value is not acceptable.
 */
export function readThreshold(kind: CriterionKind, raw: unknown): number | null | undefined {
  const spec = KINDS[kind].threshold;
  if (!spec) return null;
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  if (value > spec.max) return undefined;
  if (spec.integer && !Number.isInteger(value)) return undefined;
  return value;
}
