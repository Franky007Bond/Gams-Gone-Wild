// Application rules for the member's own analysis (REQ-010; FR-4.1-FR-4.14; SC-001, SC-003).
// Depends only on the ports below, never on Supabase or Next.js types (DR-2, DR-5). The member
// id always comes from the verified session.
import { utcDate } from "@/domain/activity";
import { toOwnActivityView } from "@/domain/mappers";
import type { ActivityRow, GroupWeeklyAverageRow } from "@/domain/records";
import {
  addDays,
  buildAnalysis,
  comparisonWeeks,
  parseRange,
  type AnalysisView,
  type GroupWeekAverage,
} from "@/domain/training";
import type { SessionUser } from "@/server/access/service";

export interface AnalysisStore {
  listOwnActivities(userId: string): Promise<ActivityRow[]>;
  /** Whether the member turned the group comparison on (FR-1.12, FR-4.12). */
  getGroupComparison(userId: string): Promise<boolean>;
  setGroupComparison(userId: string, enabled: boolean): Promise<void>;
  /**
   * Group averages for the whole weeks from `from` to `to`. The database applies its own
   * checks too: the caller's setting must be on, and weeks with too few members are left out.
   */
  groupWeeklyAverages(from: string, to: string): Promise<GroupWeeklyAverageRow[]>;
}

export interface AnalysisDeps {
  store: AnalysisStore;
  now: () => Date;
}

export type SetComparisonResult = { status: "saved"; enabled: boolean } | { status: "unavailable" };

function toGroupWeekAverage(row: GroupWeeklyAverageRow): GroupWeekAverage {
  // Explicit copy of the four averages, nothing else (SC-003).
  return {
    weekStart: row.week_start,
    minutes: Math.round(Number(row.avg_minutes)),
    distanceKm: Math.round(Number(row.avg_distance_km) * 10) / 10,
    ascentM: Math.round(Number(row.avg_ascent_m)),
    load: Math.round(Number(row.avg_load)),
  };
}

/**
 * FR-4.1-FR-4.14: the analysis for one range. Reads the member's own activities only. The group
 * averages are fetched only when the member turned the comparison on, and a failure there leaves
 * the member's own analysis intact (the comparison is simply unavailable).
 */
export async function readAnalysis(
  deps: AnalysisDeps,
  member: SessionUser,
  rangeInput: unknown,
): Promise<AnalysisView> {
  const range = parseRange(rangeInput);
  const today = utcDate(deps.now());
  const sessions = (await deps.store.listOwnActivities(member.id)).map(toOwnActivityView);

  let groupAverages: GroupWeekAverage[] | null = null;
  if (await deps.store.getGroupComparison(member.id)) {
    groupAverages = [];
    const weeks = comparisonWeeks(range, sessions, today);
    const first = weeks[0];
    const last = weeks[weeks.length - 1];
    if (first !== undefined && last !== undefined) {
      try {
        const rows = await deps.store.groupWeeklyAverages(first, addDays(last, 6));
        groupAverages = rows.map(toGroupWeekAverage);
      } catch {
        groupAverages = [];
      }
    }
  }

  return buildAnalysis({ sessions, range, today, groupAverages });
}

/** FR-4.12: turn the member's own comparison setting on or off. Only the flag is accepted. */
export async function setGroupComparison(
  deps: AnalysisDeps,
  member: SessionUser,
  enabledInput: unknown,
): Promise<SetComparisonResult> {
  const enabled = enabledInput === true || enabledInput === "on" || enabledInput === "true";
  try {
    await deps.store.setGroupComparison(member.id, enabled);
    return { status: "saved", enabled };
  } catch {
    return { status: "unavailable" };
  }
}
