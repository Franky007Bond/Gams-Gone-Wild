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

/** Row of the public.group_totals view. */
export interface GroupTotalsRow {
  sessions: number;
  total_minutes: number;
  total_ascent_m: number;
  total_distance_km: number;
}
