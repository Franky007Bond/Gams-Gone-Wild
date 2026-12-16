// Member data export and account deletion rules (REQ-018; FR-11.1-FR-11.3, NFR-5.2; SC-013).
// Pure functions and types with no React, Next.js, or vendor imports (DR-2, DR-5).
import type { ActivityRow, GoalRow } from "./records";

/** Bumped when the shape of the export file changes, so a later import can tell them apart. */
export const EXPORT_FORMAT_VERSION = 1;

export type ExportActivitySource = Pick<
  ActivityRow,
  | "activity_date"
  | "activity_type"
  | "duration_minutes"
  | "distance_km"
  | "elevation_gain_m"
  | "effort"
  | "notes"
  | "imported"
  | "only_totals"
  | "created_at"
>;

export type ExportGoalSource = Pick<GoalRow, "metric" | "target" | "paused"> & {
  created_at: string;
};

/** One saved motivation item, as the member saw it. */
export interface ExportFavoriteSource {
  saved_at: string;
  kind: string;
  body: string;
  attribution: string | null;
  video_url: string | null;
}

/**
 * The file a member downloads (FR-11.1): their activities, goals, and favorites, and nothing else.
 * No member id, no email, no other member's data, no badges or settings. Every field is copied by
 * name in `buildMemberExport`, so a column added to a table later cannot reach the file (SC-003).
 */
export interface MemberExport {
  formatVersion: number;
  exportedAt: string;
  activities: {
    date: string;
    type: string;
    durationMinutes: number;
    distanceKm: number | null;
    elevationGainM: number | null;
    effort: number | null;
    notes: string | null;
    imported: boolean;
    onlyTotals: boolean;
    createdAt: string;
  }[];
  goals: {
    metric: string;
    target: number;
    paused: boolean;
    createdAt: string;
  }[];
  favorites: {
    savedAt: string;
    kind: string;
    text: string;
    attribution: string | null;
    videoUrl: string | null;
  }[];
}

export function buildMemberExport(
  input: {
    activities: readonly ExportActivitySource[];
    goals: readonly ExportGoalSource[];
    favorites: readonly ExportFavoriteSource[];
  },
  now: Date,
): MemberExport {
  return {
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    activities: input.activities.map((row) => ({
      date: row.activity_date,
      type: row.activity_type,
      durationMinutes: row.duration_minutes,
      distanceKm: row.distance_km === null ? null : Number(row.distance_km),
      elevationGainM: row.elevation_gain_m,
      effort: row.effort,
      notes: row.notes,
      imported: row.imported,
      onlyTotals: row.only_totals,
      createdAt: row.created_at,
    })),
    goals: input.goals.map((row) => ({
      metric: row.metric,
      // numeric(10, 2): the database client may hand it over as a string.
      target: Number(row.target),
      paused: row.paused,
      createdAt: row.created_at,
    })),
    favorites: input.favorites.map((row) => ({
      savedAt: row.saved_at,
      kind: row.kind,
      text: row.body,
      attribution: row.attribution,
      videoUrl: row.video_url,
    })),
  };
}

/** The download name: fixed text and the date, never a name or an id. */
export function exportFilename(now: Date): string {
  return `gams-gone-wild-export-${now.toISOString().slice(0, 10)}.json`;
}

export function serializeExport(data: MemberExport): string {
  return `${JSON.stringify(data, null, 2)}\n`;
}

export type ExportFormState =
  | { status: "idle" }
  | { status: "ready"; filename: string; json: string }
  | { status: "unavailable" };

export type DeleteAccountFormState =
  | { status: "idle" }
  | { status: "deleted" }
  | { status: "confirmation_required" | "organizer_blocked" | "unavailable" };

/** Anything other than an explicit "yes" from the confirmation panel means not confirmed. */
export function isConfirmed(value: unknown): boolean {
  return value === "yes";
}
