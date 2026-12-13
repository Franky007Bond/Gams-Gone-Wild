// FR-2.4: the seven activity types. Values mirror the activities.activity_type check
// constraint in supabase/migrations; a test keeps the two in step.
export const ACTIVITY_TYPES = [
  "hiking_walking",
  "running",
  "cycling",
  "stair_vertical",
  "strength",
  "mobility_yoga",
  "other",
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export function isActivityType(value: unknown): value is ActivityType {
  return typeof value === "string" && (ACTIVITY_TYPES as readonly string[]).includes(value);
}
