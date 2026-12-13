import { beforeEach, describe, expect, it } from "vitest";
import type { ReactionKey } from "@/domain/feed";
import type {
  CheerRow,
  FeedActivityRow,
  GroupTotalsRow,
  GroupWeekRow,
  ProfileRow,
} from "@/domain/records";
import {
  HIGHLIGHT_WEEKS,
  giveCheer,
  readFeed,
  readGroupSummary,
  takeBackCheer,
  type FeedDeps,
  type FeedStore,
} from "./service";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-16T10:00:00Z");

function activity(n: number, userId: string, over: Partial<FeedActivityRow> = {}): FeedActivityRow {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    user_id: userId,
    activity_date: "2026-12-10",
    created_at: `2026-12-10T10:00:0${n}Z`,
    duration_minutes: 60,
    distance_km: null,
    elevation_gain_m: null,
    imported: false,
    activity_type: "running",
    notes: null,
    ...over,
  };
}

/** In-memory store: the feed is the masked view, cheers are unique per member and activity. */
function memoryStore() {
  const feed: FeedActivityRow[] = [];
  const profiles: ProfileRow[] = [];
  const cheers: CheerRow[] = [];
  const calls = { weeks: [] as [string, string][], limits: [] as number[] };
  let totals: GroupTotalsRow | null = null;
  let weeks: GroupWeekRow[] = [];
  let fail = false;
  const guard = () => {
    if (fail) throw new Error("down");
  };
  const store: FeedStore = {
    async listFeed(limit) {
      guard();
      calls.limits.push(limit);
      return feed.slice(0, limit);
    },
    async getFeedActivity(id) {
      guard();
      return feed.find((a) => a.id === id) ?? null;
    },
    async listProfiles(ids) {
      return profiles.filter((p) => ids.includes(p.id));
    },
    async listCheers(ids) {
      return cheers.filter((c) => ids.includes(c.activity_id));
    },
    async setCheer(userId, activityId, reaction: ReactionKey) {
      guard();
      const existing = cheers.find((c) => c.activity_id === activityId && c.user_id === userId);
      if (existing) {
        existing.reaction = reaction;
        return { created: false };
      }
      cheers.push({ activity_id: activityId, user_id: userId, reaction });
      return { created: true };
    },
    async removeCheer(userId, activityId) {
      guard();
      const index = cheers.findIndex((c) => c.activity_id === activityId && c.user_id === userId);
      if (index < 0) return false;
      cheers.splice(index, 1);
      return true;
    },
    async groupTotals() {
      guard();
      return totals;
    },
    async groupWeeks(from, to) {
      guard();
      calls.weeks.push([from, to]);
      return weeks;
    },
  };
  return {
    store,
    feed,
    profiles,
    cheers,
    calls,
    setTotals: (t: GroupTotalsRow | null) => (totals = t),
    setWeeks: (w: GroupWeekRow[]) => (weeks = w),
    breakIt: () => (fail = true),
  };
}

let memory: ReturnType<typeof memoryStore>;
let deps: FeedDeps;

beforeEach(() => {
  memory = memoryStore();
  deps = { store: memory.store, now: () => NOW };
});

describe("REQ-013 AC-01 reading the feed", () => {
  it("returns newest-first cards with name and numbers, and nothing for an empty group", async () => {
    expect(await readFeed(deps, ME)).toEqual([]);
    memory.profiles.push({
      id: BOB.id,
      display_name: "Bob",
      avatar_kind: "emoji",
      avatar_value: "🐐",
      created_at: NOW.toISOString(),
    });
    memory.feed.push(activity(1, BOB.id), activity(2, BOB.id));
    const items = await readFeed(deps, ME);
    expect(items.map((i) => i.activity.id)).toEqual([memory.feed[1]!.id, memory.feed[0]!.id]);
    expect(items[0]!.member?.displayName).toBe("Bob");
  });

  it("asks the store for the requested number of entries", async () => {
    memory.feed.push(activity(1, BOB.id), activity(2, BOB.id), activity(3, BOB.id));
    expect(await readFeed(deps, ME, 2)).toHaveLength(2);
    expect(memory.calls.limits).toEqual([2]);
  });
});

describe("REQ-013 AC-02 giving, changing, and removing a reaction", () => {
  it("gives one cheer; a second reaction changes it instead of adding another", async () => {
    const target = activity(1, BOB.id);
    memory.feed.push(target);
    expect(await giveCheer(deps, ME, target.id, "fist_bump")).toEqual({
      status: "saved",
      change: "created",
    });
    expect(await giveCheer(deps, ME, target.id, "flex")).toEqual({
      status: "saved",
      change: "changed",
    });
    expect(memory.cheers).toEqual([{ activity_id: target.id, user_id: ME.id, reaction: "flex" }]);
    // The activity itself is untouched.
    expect(memory.feed[0]).toEqual(target);
  });

  it("removes the member's own cheer and leaves other members' cheers alone", async () => {
    const target = activity(1, BOB.id);
    memory.feed.push(target);
    memory.cheers.push({ activity_id: target.id, user_id: "other", reaction: "flex" });
    await giveCheer(deps, ME, target.id, "high_five");
    expect(await takeBackCheer(deps, ME, target.id)).toEqual({ status: "removed" });
    expect(memory.cheers.map((c) => c.user_id)).toEqual(["other"]);
    // Removing again is not an error.
    expect(await takeBackCheer(deps, ME, target.id)).toEqual({ status: "removed" });
  });

  it("rejects an unknown reaction without changing anything", async () => {
    const target = activity(1, BOB.id);
    memory.feed.push(target);
    expect(await giveCheer(deps, ME, target.id, "boo")).toEqual({ status: "invalid" });
    expect(await giveCheer(deps, ME, target.id, undefined)).toEqual({ status: "invalid" });
    expect(memory.cheers).toEqual([]);
  });

  it("denies a cheer on an unknown activity, a malformed id, or the member's own activity", async () => {
    const own = activity(1, ME.id);
    memory.feed.push(own);
    expect(await giveCheer(deps, ME, activity(9, BOB.id).id, "flex")).toEqual({
      status: "not_found",
    });
    expect(await giveCheer(deps, ME, "nope", "flex")).toEqual({ status: "not_found" });
    expect(await giveCheer(deps, ME, own.id, "flex")).toEqual({ status: "own_activity" });
    expect(await takeBackCheer(deps, ME, 42)).toEqual({ status: "not_found" });
    expect(memory.cheers).toEqual([]);
  });

  it("cannot remove another member's cheer, because removal is scoped to the caller", async () => {
    const target = activity(1, ME.id);
    memory.feed.push(target);
    memory.cheers.push({ activity_id: target.id, user_id: BOB.id, reaction: "flex" });
    await takeBackCheer(deps, ME, target.id);
    expect(memory.cheers).toHaveLength(1);
  });

  it("fails closed with a friendly status when persistence is down", async () => {
    const target = activity(1, BOB.id);
    memory.feed.push(target);
    memory.breakIt();
    expect(await giveCheer(deps, ME, target.id, "flex")).toEqual({ status: "unavailable" });
    expect(await takeBackCheer(deps, ME, target.id)).toEqual({ status: "unavailable" });
  });
});

describe("REQ-013 AC-03 only-totals activities and totals", () => {
  it("passes the masked view through so another member sees the numbers only", async () => {
    memory.feed.push(
      activity(1, BOB.id, { activity_type: null, notes: null, duration_minutes: 45 }),
    );
    const [item] = await readFeed(deps, ME);
    expect(item!.activity).toMatchObject({
      type: null,
      notes: null,
      numbersOnly: true,
      durationMinutes: 45,
    });
  });

  it("lets a member cheer an only-totals activity, whose numbers are visible", async () => {
    const hidden = activity(1, BOB.id, { activity_type: null, notes: null });
    memory.feed.push(hidden);
    expect((await giveCheer(deps, ME, hidden.id, "flex")).status).toBe("saved");
  });

  it("reports group totals as the database counts them, and zeros for an empty group", async () => {
    expect((await readGroupSummary(deps)).totals).toEqual({
      sessions: 0,
      totalMinutes: 0,
      totalAscentM: 0,
      totalDistanceKm: 0,
    });
    memory.setTotals({
      sessions: 4,
      total_minutes: 240,
      total_ascent_m: 900,
      total_distance_km: 12.5,
    });
    expect((await readGroupSummary(deps)).totals).toEqual({
      sessions: 4,
      totalMinutes: 240,
      totalAscentM: 900,
      totalDistanceKm: 12.5,
    });
  });
});

describe("REQ-013 AC-04 group highlights", () => {
  it("builds highlights from the weekly group figures over a fixed window of weeks", async () => {
    memory.setWeeks([
      { week_start: "2026-11-23", total_minutes: 900, activity_types: 3, active_members: 4 },
      { week_start: "2026-11-30", total_minutes: 300, activity_types: 2, active_members: 4 },
      { week_start: "2026-12-07", total_minutes: 700, activity_types: 5, active_members: 4 },
    ]);
    const { highlights } = await readGroupSummary(deps);
    expect(highlights.mostVariedWeek).toEqual({ weekStart: "2026-12-07", types: 5 });
    expect(highlights.biggestComeback).toEqual({ weekStart: "2026-12-07", extraMinutes: 400 });
    // The window ends today and starts HIGHLIGHT_WEEKS Mondays back.
    expect(memory.calls.weeks).toEqual([["2026-09-28", "2026-12-16"]]);
    expect(HIGHLIGHT_WEEKS).toBe(12);
  });

  it("shows no highlights when the data does not support them", async () => {
    expect((await readGroupSummary(deps)).highlights).toEqual({
      mostVariedWeek: null,
      biggestComeback: null,
    });
  });
});
