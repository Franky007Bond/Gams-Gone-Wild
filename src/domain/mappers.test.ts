import { describe, expect, it } from "vitest";
import {
  DEFAULT_EFFORT,
  toFeedActivityView,
  toGroupTotalsView,
  toMemberProfileView,
  toMemberSettingsView,
  toOwnActivityView,
} from "./mappers";
import type { ActivityRow, FeedActivityRow } from "./records";

const activity: ActivityRow = {
  id: "a1",
  user_id: "u1",
  activity_date: "2026-12-10",
  activity_type: "running",
  duration_minutes: 45,
  distance_km: 7.5,
  elevation_gain_m: 80,
  effort: 6,
  notes: "felt good",
  imported: false,
  only_totals: false,
  created_at: "2026-12-10T10:00:00Z",
  updated_at: "2026-12-10T10:00:00Z",
};

const feedRow: FeedActivityRow = {
  id: "a1",
  user_id: "u1",
  activity_date: "2026-12-10",
  created_at: "2026-12-10T10:00:00Z",
  duration_minutes: 45,
  distance_km: 7.5,
  elevation_gain_m: 80,
  imported: true,
  activity_type: "running",
  notes: "felt good",
};

describe("derived-data view models (REQ-006 AC-03)", () => {
  it("AC-03 own activity view contains only the authorized fields, even if the row has extra columns", () => {
    const view = toOwnActivityView({ ...activity, secret_column: "x" } as ActivityRow);
    expect(Object.keys(view).sort()).toEqual(
      [
        "date",
        "distanceKm",
        "durationMinutes",
        "effort",
        "effortEstimated",
        "effortForLoad",
        "elevationGainM",
        "id",
        "imported",
        "notes",
        "onlyTotals",
        "type",
      ].sort(),
    );
    expect(view).not.toHaveProperty("user_id");
    expect(view).not.toHaveProperty("secret_column");
  });

  it("AC-03 missing effort counts as 5 and is marked estimated (FR-2.16)", () => {
    const view = toOwnActivityView({ ...activity, effort: null });
    expect(view.effort).toBeNull();
    expect(view.effortForLoad).toBe(DEFAULT_EFFORT);
    expect(view.effortEstimated).toBe(true);
    expect(toOwnActivityView(activity).effortEstimated).toBe(false);
    expect(toOwnActivityView(activity).effortForLoad).toBe(6);
  });

  it("AC-03 feed view never exposes effort or the raw owner row", () => {
    const view = toFeedActivityView({ ...feedRow, effort: 9 } as FeedActivityRow, "u2");
    expect(view).not.toHaveProperty("effort");
    expect(view).not.toHaveProperty("user_id");
    expect(view.memberId).toBe("u1");
    expect(view.numbersOnly).toBe(false);
    expect(view.type).toBe("running");
    expect(view.notes).toBe("felt good");
  });

  it("AC-03 only-totals activity shows numbers but no type or notes to other members (FR-6.8)", () => {
    const masked: FeedActivityRow = { ...feedRow, activity_type: null, notes: "leaked?" };
    const view = toFeedActivityView(masked, "u2");
    expect(view.type).toBeNull();
    expect(view.notes).toBeNull();
    expect(view.numbersOnly).toBe(true);
    expect(view.durationMinutes).toBe(45);
    expect(view.elevationGainM).toBe(80);
  });

  it("AC-03 masked feed row is not flagged numbers-only for its owner", () => {
    const view = toFeedActivityView({ ...feedRow, activity_type: null, notes: "mine" }, "u1");
    expect(view.numbersOnly).toBe(false);
    expect(view.notes).toBe("mine");
  });

  it("AC-03 profile view carries display name and avatar only", () => {
    const view = toMemberProfileView({
      id: "u1",
      display_name: "Sam",
      avatar_kind: "emoji",
      avatar_value: "🐐",
      created_at: "2026-12-01T00:00:00Z",
    });
    expect(view).toEqual({ id: "u1", displayName: "Sam", avatar: { kind: "emoji", value: "🐐" } });
  });

  it("AC-03 settings view reports acknowledgement as a boolean, not a timestamp", () => {
    const base = {
      user_id: "u1",
      privacy_acknowledged_at: "2026-12-01T00:00:00Z",
      weekly_email_opt_in: true,
      quiet_astro: false,
      group_comparison: true,
      updated_at: "2026-12-01T00:00:00Z",
    };
    expect(toMemberSettingsView(base)).toEqual({
      privacyAcknowledged: true,
      weeklyEmailOptIn: true,
      quietAstro: false,
      groupComparison: true,
    });
    expect(
      toMemberSettingsView({ ...base, privacy_acknowledged_at: null }).privacyAcknowledged,
    ).toBe(false);
  });

  it("AC-03 group totals are plain numbers", () => {
    expect(
      toGroupTotalsView({
        sessions: "3",
        total_minutes: "120",
        total_ascent_m: "900",
        total_distance_km: "21.5",
      } as never),
    ).toEqual({ sessions: 3, totalMinutes: 120, totalAscentM: 900, totalDistanceKm: 21.5 });
  });
});
