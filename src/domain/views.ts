// Authorized view models (SC-003). Only these shapes cross the server/browser boundary.
import type { ActivityType } from "./activity-types";

/** The member's own activity: everything the owner may see and edit. */
export interface OwnActivityView {
  id: string;
  date: string;
  type: ActivityType;
  durationMinutes: number;
  distanceKm: number | null;
  elevationGainM: number | null;
  /** Entered effort, or null when missing. */
  effort: number | null;
  /** Effort used for training load: the entered value, or 5 when missing (FR-2.16). */
  effortForLoad: number;
  /** True when effortForLoad is the default 5 rather than a member-entered value. */
  effortEstimated: boolean;
  notes: string | null;
  imported: boolean;
  onlyTotals: boolean;
}

/** An activity as other members see it in the group feed (FR-6.1, FR-6.8). */
export interface FeedActivityView {
  id: string;
  memberId: string;
  date: string;
  durationMinutes: number;
  distanceKm: number | null;
  elevationGainM: number | null;
  imported: boolean;
  /** Null when hidden by only-totals for another member. */
  type: ActivityType | null;
  /** Null when hidden by only-totals for another member. */
  notes: string | null;
  /** True when this member's activity is shown as numbers only to the viewer. */
  numbersOnly: boolean;
}

export interface MemberProfileView {
  id: string;
  displayName: string;
  avatar: { kind: "emoji" | "astro_pose"; value: string };
}

/** Private to the member (FR-1.12). Never returned for another member. */
export interface MemberSettingsView {
  privacyAcknowledged: boolean;
  weeklyEmailOptIn: boolean;
  quietAstro: boolean;
  groupComparison: boolean;
}

export interface GroupTotalsView {
  sessions: number;
  totalMinutes: number;
  totalAscentM: number;
  totalDistanceKm: number;
}
