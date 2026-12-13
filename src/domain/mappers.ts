// Row -> view mapping. Every field is copied explicitly (never spread), so a column added to
// a table or view cannot reach the browser by accident (SC-003, SC-011).
import type {
  ActivityRow,
  FeedActivityRow,
  GroupTotalsRow,
  MemberSettingsRow,
  ProfileRow,
} from "./records";
import type {
  FeedActivityView,
  GroupTotalsView,
  MemberProfileView,
  MemberSettingsView,
  OwnActivityView,
} from "./views";

/** FR-2.16: effort used for training load when none was entered. */
export const DEFAULT_EFFORT = 5;

export function toOwnActivityView(row: ActivityRow): OwnActivityView {
  const effortEstimated = row.effort === null;
  return {
    id: row.id,
    date: row.activity_date,
    type: row.activity_type,
    durationMinutes: row.duration_minutes,
    distanceKm: row.distance_km,
    elevationGainM: row.elevation_gain_m,
    effort: row.effort,
    effortForLoad: row.effort ?? DEFAULT_EFFORT,
    effortEstimated,
    notes: row.notes,
    imported: row.imported,
    onlyTotals: row.only_totals,
  };
}

/**
 * The database view already masks only-totals activities. The mapper hides type and notes
 * again whenever the view reported them as null, and never exposes effort at all.
 */
export function toFeedActivityView(row: FeedActivityRow, viewerId: string): FeedActivityView {
  const isOwn = row.user_id === viewerId;
  const hidden = row.activity_type === null;
  return {
    id: row.id,
    memberId: row.user_id,
    date: row.activity_date,
    durationMinutes: row.duration_minutes,
    distanceKm: row.distance_km,
    elevationGainM: row.elevation_gain_m,
    imported: row.imported,
    type: row.activity_type,
    notes: hidden && !isOwn ? null : row.notes,
    numbersOnly: hidden && !isOwn,
  };
}

export function toMemberProfileView(row: ProfileRow): MemberProfileView {
  return {
    id: row.id,
    displayName: row.display_name,
    avatar: { kind: row.avatar_kind, value: row.avatar_value },
  };
}

export function toMemberSettingsView(row: MemberSettingsRow): MemberSettingsView {
  return {
    privacyAcknowledged: row.privacy_acknowledged_at !== null,
    weeklyEmailOptIn: row.weekly_email_opt_in,
    quietAstro: row.quiet_astro,
    groupComparison: row.group_comparison,
  };
}

export function toGroupTotalsView(row: GroupTotalsRow): GroupTotalsView {
  return {
    sessions: Number(row.sessions),
    totalMinutes: Number(row.total_minutes),
    totalAscentM: Number(row.total_ascent_m),
    totalDistanceKm: Number(row.total_distance_km),
  };
}
