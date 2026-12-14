// FR-3.13: maps the activity label of a Garmin GPX/TCX file to one of the seven activity types.
// Case-insensitive. TCX `Other`, a missing label, and every unknown value map to "other" (FR-3.7).
import type { ActivityType } from "@/domain/activity-types";

// Order matters only where a label could contain words of two rules; the specification lists
// none, so the order follows FR-3.13. `running` covers the TCX `Running` sport and GPX types such
// as `trail_running`; `biking` covers the TCX `Biking` sport and GPX types such as `road_biking`.
const RULES: ReadonlyArray<readonly [ActivityType, readonly string[]]> = [
  ["running", ["running"]],
  ["cycling", ["cycling", "biking"]],
  ["hiking_walking", ["hiking", "walking"]],
  ["stair_vertical", ["stair"]],
  ["strength", ["strength"]],
  ["mobility_yoga", ["yoga", "pilates"]],
];

/** The activity type for a file's activity label. The label itself is never kept or shown. */
export function mapActivityLabel(label: string | null | undefined): ActivityType {
  const lower = (label ?? "").toLowerCase();
  const rule = RULES.find(([, words]) => words.some((word) => lower.includes(word)));
  return rule ? rule[0] : "other";
}
