// Persistence row shapes as the server reads them (snake_case, plain data, no vendor types).
// These are never sent to the browser; views.ts holds the authorized shapes (SC-003).
import type { ActivityType } from "./activity-types";

export interface ActivityRow {
  id: string;
  user_id: string;
  activity_date: string;
  activity_type: ActivityType;
  duration_minutes: number;
  distance_km: number | null;
  elevation_gain_m: number | null;
  effort: number | null;
  notes: string | null;
  imported: boolean;
  only_totals: boolean;
  created_at: string;
  updated_at: string;
}

/** Row of the public.feed_activities view: effort is absent and masked fields may be null. */
export interface FeedActivityRow {
  id: string;
  user_id: string;
  activity_date: string;
  created_at: string;
  duration_minutes: number;
  distance_km: number | null;
  elevation_gain_m: number | null;
  imported: boolean;
  activity_type: ActivityType | null;
  notes: string | null;
}

export interface ProfileRow {
  id: string;
  display_name: string;
  avatar_kind: "emoji" | "astro_pose";
  avatar_value: string;
  created_at: string;
}

export interface MemberSettingsRow {
  user_id: string;
  privacy_acknowledged_at: string | null;
  weekly_email_opt_in: boolean;
  quiet_astro: boolean;
  group_comparison: boolean;
  updated_at: string;
}

export interface GoalRow {
  id: string;
  user_id: string;
  metric: "hours" | "ascent" | "distance" | "sessions";
  /** numeric(10, 2): the database client may return it as a string. */
  target: number | string;
  paused: boolean;
  /** The highest milestone already announced, and the Monday of the week it belongs to. */
  milestone_week: string | null;
  milestone_level: number;
  created_at: string;
  updated_at: string;
}

/** Row of public.badge_catalogue. `threshold` is numeric(12, 2): it may arrive as a string. */
export interface BadgeCatalogueRow {
  key: string;
  family: string;
  name: string;
  description: string;
  criterion: string;
  threshold: number | string | null;
  sort_order: number;
  active: boolean;
}

export interface UserBadgeRow {
  user_id: string;
  badge_key: string;
  earned_at: string;
}

export interface GroupBadgeRow {
  badge_key: string;
  challenge_id: string | null;
  earned_at: string;
}

/** Row of public.group_challenges. */
export interface ChallengeRow {
  id: string;
  metric: "ascent" | "time" | "distance" | "sessions";
  /** numeric(12, 2): the database client may return it as a string. */
  target: number | string;
  period_start: string;
  period_end: string;
  status: "active" | "ended";
  target_reached_at: string | null;
  ended_at: string | null;
  created_at: string;
}

/** Row of public.group_weekly_averages():averages only, never a member (REQ-010, FR-4.12). */
export interface GroupWeeklyAverageRow {
  week_start: string;
  avg_minutes: number | string;
  avg_distance_km: number | string;
  avg_ascent_m: number | string;
  avg_load: number | string;
}

/** Row of public.cheers. The reaction is stored as text and checked again when read. */
export interface CheerRow {
  activity_id: string;
  user_id: string;
  reaction: string;
}

/** Row of public.group_weekly_highlights(): one week of the whole group, never a member (REQ-013). */
export interface GroupWeekRow {
  week_start: string;
  total_minutes: number | string;
  activity_types: number | string;
  active_members: number | string;
}

/** Row of the public.group_totals view. */
export interface GroupTotalsRow {
  sessions: number;
  total_minutes: number;
  total_ascent_m: number;
  total_distance_km: number;
}
