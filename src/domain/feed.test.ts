import { describe, expect, it } from "vitest";
import type { CheerRow, FeedActivityRow, GroupWeekRow, ProfileRow } from "./records";
import {
  FEED_LIMIT,
  buildFeed,
  buildHighlights,
  isActivityId,
  isReactionKey,
  sortNewestFirst,
} from "./feed";

const ME = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const CY = "33333333-3333-4333-8333-333333333333";

function row(n: number, over: Partial<FeedActivityRow> = {}): FeedActivityRow {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    user_id: BOB,
    activity_date: "2026-12-10",
    created_at: "2026-12-10T10:00:00Z",
    duration_minutes: 60,
    distance_km: 5,
    elevation_gain_m: 300,
    imported: false,
    activity_type: "hiking_walking",
    notes: "Lovely",
    ...over,
  };
}

const profiles: ProfileRow[] = [
  {
    id: BOB,
    display_name: "Bob",
    avatar_kind: "emoji",
    avatar_value: "🐐",
    created_at: "2026-12-01T00:00:00Z",
  },
];

function cheer(activity: FeedActivityRow, user: string, reaction: string): CheerRow {
  return { activity_id: activity.id, user_id: user, reaction };
}

describe("REQ-013 AC-01 feed", () => {
  it("lists newest first by date, then by when it was logged, then by id", () => {
    const a = row(1, { activity_date: "2026-12-09" });
    const b = row(2, { activity_date: "2026-12-10", created_at: "2026-12-10T08:00:00Z" });
    const c = row(3, { activity_date: "2026-12-10", created_at: "2026-12-10T09:00:00Z" });
    const d = row(4, { activity_date: "2026-12-10", created_at: "2026-12-10T09:00:00Z" });
    const ids = sortNewestFirst([a, b, c, d]).map((r) => r.id);
    expect(ids).toEqual([d.id, c.id, b.id, a.id]);
    // Equal rows keep a stable order and the input is not mutated.
    expect(sortNewestFirst([a, a]).length).toBe(2);
  });

  it("shows avatar, name, type, numbers, and note of another member's activity", () => {
    const [item] = buildFeed({ rows: [row(1)], profiles, cheers: [], viewerId: ME });
    expect(item!.member).toEqual({
      id: BOB,
      displayName: "Bob",
      avatar: { kind: "emoji", value: "🐐" },
    });
    expect(item!.activity).toMatchObject({
      type: "hiking_walking",
      durationMinutes: 60,
      distanceKm: 5,
      elevationGainM: 300,
      notes: "Lovely",
      numbersOnly: false,
    });
  });

  it("never carries effort or an owner-only field to the browser", () => {
    const [item] = buildFeed({ rows: [row(1)], profiles, cheers: [], viewerId: ME });
    expect(JSON.stringify(item)).not.toMatch(/effort|only_totals|onlyTotals/);
  });

  it("falls back to no member when the profile is missing, and caps at the limit", () => {
    const rows = Array.from({ length: FEED_LIMIT + 5 }, (_, i) => row(i + 1, { user_id: CY }));
    const items = buildFeed({ rows, profiles, cheers: [], viewerId: ME });
    expect(items).toHaveLength(FEED_LIMIT);
    expect(items[0]!.member).toBeNull();
    expect(buildFeed({ rows, profiles, cheers: [], viewerId: ME, limit: 2 })).toHaveLength(2);
  });
});

describe("REQ-013 AC-02 reactions", () => {
  it("accepts exactly the Astro reactions and activity ids shaped like uuids", () => {
    expect(["fist_bump", "high_five", "flex"].every(isReactionKey)).toBe(true);
    expect([isReactionKey("sad"), isReactionKey(3), isReactionKey(undefined)]).toEqual([
      false,
      false,
      false,
    ]);
    expect(isActivityId(row(1).id)).toBe(true);
    expect([isActivityId("1; drop table"), isActivityId(5)]).toEqual([false, false]);
  });

  it("counts one reaction per member, marks the viewer's own, and never lists who cheered", () => {
    const a = row(1);
    const items = buildFeed({
      rows: [a],
      profiles,
      cheers: [cheer(a, ME, "flex"), cheer(a, CY, "flex"), cheer(a, "x", "high_five")],
      viewerId: ME,
    });
    expect(items[0]!.cheers).toEqual({
      counts: { fist_bump: 0, high_five: 1, flex: 2 },
      total: 3,
      mine: "flex",
      canCheer: true,
    });
    expect(JSON.stringify(items[0]!.cheers)).not.toContain(CY);
  });

  it("ignores a stored reaction that is not an Astro reaction and cheers on other activities", () => {
    const a = row(1);
    const b = row(2);
    const [item] = buildFeed({
      rows: [a],
      profiles,
      cheers: [cheer(a, CY, "unknown"), cheer(b, CY, "flex")],
      viewerId: ME,
    });
    expect(item!.cheers.total).toBe(0);
    expect(item!.cheers.mine).toBeNull();
  });

  it("does not offer a cheer on the member's own activity", () => {
    const own = row(1, { user_id: ME });
    expect(buildFeed({ rows: [own], profiles, cheers: [], viewerId: ME })[0]!.cheers.canCheer).toBe(
      false,
    );
  });
});

describe("REQ-013 AC-03 only totals", () => {
  const hidden = row(1, { activity_type: null, notes: null });

  it("shows another member's only-totals activity as numbers", () => {
    const [item] = buildFeed({ rows: [hidden], profiles, cheers: [], viewerId: ME });
    expect(item!.activity).toMatchObject({
      type: null,
      notes: null,
      numbersOnly: true,
      durationMinutes: 60,
      distanceKm: 5,
      elevationGainM: 300,
    });
  });

  it("hides a note again even if the view leaked one for another member", () => {
    const leaky = row(1, { activity_type: null, notes: "secret" });
    const [item] = buildFeed({ rows: [leaky], profiles, cheers: [], viewerId: ME });
    expect(item!.activity.notes).toBeNull();
  });

  it("shows the member their own only-totals activity in full", () => {
    const own = row(1, { user_id: ME, activity_type: null, notes: "mine" });
    const [item] = buildFeed({ rows: [own], profiles, cheers: [], viewerId: ME });
    expect(item!.activity.numbersOnly).toBe(false);
    expect(item!.activity.notes).toBe("mine");
  });
});

function week(start: string, minutes: number, types: number, members = 3): GroupWeekRow {
  return {
    week_start: start,
    total_minutes: minutes,
    activity_types: types,
    active_members: members,
  };
}

describe("REQ-013 AC-04 highlights", () => {
  it("has nothing to show without data", () => {
    expect(buildHighlights([])).toEqual({ mostVariedWeek: null, biggestComeback: null });
  });

  it("picks the week with the most different activity types, the latest on a tie", () => {
    const result = buildHighlights([
      week("2026-11-02", 300, 2),
      week("2026-11-09", 300, 4),
      week("2026-11-16", 300, 4),
      week("2026-11-23", 300, 3),
    ]);
    expect(result.mostVariedWeek).toEqual({ weekStart: "2026-11-16", types: 4 });
  });

  it("needs at least two types, and ignores weeks with fewer than three active members", () => {
    expect(buildHighlights([week("2026-11-02", 300, 1)]).mostVariedWeek).toBeNull();
    expect(buildHighlights([week("2026-11-02", 300, 6, 2)]).mostVariedWeek).toBeNull();
    // Numbers may arrive as strings from the database.
    const strings: GroupWeekRow = {
      week_start: "2026-11-02",
      total_minutes: "300",
      activity_types: "3",
      active_members: "4",
    };
    expect(buildHighlights([strings]).mostVariedWeek).toEqual({
      weekStart: "2026-11-02",
      types: 3,
    });
  });

  it("finds the biggest rise after a lighter week that followed a heavier one", () => {
    const result = buildHighlights([
      week("2026-11-02", 900, 1),
      week("2026-11-09", 300, 1),
      week("2026-11-16", 600, 1),
      week("2026-11-23", 100, 1),
      week("2026-11-30", 800, 1),
    ]);
    expect(result.biggestComeback).toEqual({ weekStart: "2026-11-30", extraMinutes: 700 });
  });

  it("keeps the latest of equal comebacks and ignores unsorted input order", () => {
    const result = buildHighlights([
      week("2026-11-23", 400, 1),
      week("2026-11-02", 900, 1),
      week("2026-11-16", 900, 1),
      week("2026-11-09", 300, 1),
    ]);
    // 11-02: 900 -> 11-09: 300 -> 11-16: 900 (+600). Then 900 -> 400 -> none (no fourth week).
    expect(result.biggestComeback).toEqual({ weekStart: "2026-11-16", extraMinutes: 600 });
    const tie = buildHighlights([
      week("2026-11-02", 900, 1),
      week("2026-11-09", 300, 1),
      week("2026-11-16", 500, 1),
      week("2026-11-23", 100, 1),
      week("2026-11-30", 300, 1),
    ]);
    expect(tie.biggestComeback).toEqual({ weekStart: "2026-11-30", extraMinutes: 200 });
  });

  it("is not a comeback without a dip, without a rise, or across a gap in the weeks", () => {
    expect(
      buildHighlights([
        week("2026-11-02", 300, 1),
        week("2026-11-09", 600, 1),
        week("2026-11-16", 900, 1),
      ]).biggestComeback,
    ).toBeNull();
    expect(
      buildHighlights([
        week("2026-11-02", 900, 1),
        week("2026-11-09", 300, 1),
        week("2026-11-16", 300, 1),
      ]).biggestComeback,
    ).toBeNull();
    expect(
      buildHighlights([
        week("2026-11-02", 900, 1),
        week("2026-11-16", 300, 1),
        week("2026-11-23", 600, 1),
      ]).biggestComeback,
    ).toBeNull();
    expect(
      buildHighlights([
        week("2026-11-02", 900, 1),
        week("2026-11-09", 300, 1),
        week("2026-11-23", 600, 1),
      ]).biggestComeback,
    ).toBeNull();
  });

  it("describes the group only: a highlight has no member in it", () => {
    const result = buildHighlights([
      week("2026-11-02", 900, 3),
      week("2026-11-09", 300, 3),
      week("2026-11-16", 600, 3),
    ]);
    expect(JSON.stringify(result)).not.toMatch(/member|user|name|rank/i);
  });
});
