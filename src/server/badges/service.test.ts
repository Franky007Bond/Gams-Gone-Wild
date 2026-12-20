import { describe, expect, it } from "vitest";
import type { GroupFacts, MemberFacts } from "@/domain/badges";
import type { BadgeCatalogueRow } from "@/domain/records";
import {
  createBadgeEffects,
  evaluateBadges,
  readGroupBadges,
  readShelf,
  readUnseenBadges,
  type BadgeAwardStore,
  type BadgeDeps,
  type BadgeReadStore,
} from "./service";

const ALICE = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-16T10:00:00Z");

function row(
  key: string,
  family: string,
  criterion: string,
  threshold: number | null,
  order: number,
): BadgeCatalogueRow {
  return {
    key,
    family,
    name: `Name ${key}`,
    description: `About ${key}`,
    criterion,
    threshold,
    sort_order: order,
    active: true,
  };
}

const CATALOGUE = [
  row("first-steps", "consistency", "sessions_total", 1, 1),
  row("molehill", "climbing", "ascent_total", 500, 2),
  row("rifugio", "climbing", "ascent_total", 1000, 3),
  row("group-summit-1", "group", "group_ascent_total", 10000, 4),
  row("champions", "group", "challenge_completed", null, 5),
];

function session(date: string, ascent: number | null = null) {
  return {
    date,
    type: "hiking_walking" as const,
    durationMinutes: 60,
    distanceKm: null,
    elevationGainM: ascent,
    effortForLoad: 5,
    effortEstimated: true,
    imported: false,
  };
}

interface World {
  sessions: Map<string, ReturnType<typeof session>[]>;
  memberBadges: Map<string, Map<string, string>>;
  groupBadges: Map<string, { at: string; challengeId: string | null }>;
  group: GroupFacts;
  challengeId: string | null;
  catalogue: BadgeCatalogueRow[];
  failMember: boolean;
  failGroup: boolean;
  failCatalogue: boolean;
  failMarkSeen: boolean;
  /** Member id to the keys whose celebration was shown. */
  seen: Map<string, Set<string>>;
  awardCalls: number;
}

function world(overrides: Partial<World> = {}): World {
  return {
    sessions: new Map(),
    memberBadges: new Map(),
    groupBadges: new Map(),
    group: { ascentM: 0, minutes: 0, everyoneActive: false, challengeCompleted: false },
    challengeId: null,
    catalogue: CATALOGUE,
    failMember: false,
    failGroup: false,
    failCatalogue: false,
    failMarkSeen: false,
    seen: new Map(),
    awardCalls: 0,
    ...overrides,
  };
}

function deps(w: World): BadgeDeps {
  const reads: BadgeReadStore = {
    async readCatalogue() {
      if (w.failCatalogue) throw new Error("down");
      return w.catalogue;
    },
    async readMemberFacts(userId): Promise<Omit<MemberFacts, "today">> {
      if (w.failMember) throw new Error("down");
      return {
        sessions: w.sessions.get(userId) ?? [],
        cheersGiven: 0,
        favoritesSaved: 0,
        approvedSuggestions: 0,
      };
    },
    async listEarned(userId) {
      return new Map(w.memberBadges.get(userId) ?? []);
    },
    async listEarnedGroup() {
      return new Map([...w.groupBadges].map(([key, v]) => [key, v.at]));
    },
    async listUnseen(userId) {
      return [...(w.memberBadges.get(userId) ?? new Map<string, string>()).keys()].filter(
        (key) => !(w.seen.get(userId) ?? new Set<string>()).has(key),
      );
    },
  };
  const awards: BadgeAwardStore = {
    async readGroupFacts() {
      if (w.failGroup) throw new Error("down");
      return { facts: w.group, challengeId: w.challengeId };
    },
    async awardMember(userId, keys) {
      w.awardCalls += 1;
      const mine = w.memberBadges.get(userId) ?? new Map<string, string>();
      const created: string[] = [];
      for (const key of keys) {
        if (!mine.has(key)) {
          mine.set(key, NOW.toISOString());
          created.push(key);
        }
      }
      w.memberBadges.set(userId, mine);
      return created;
    },
    async awardGroup(list) {
      const created: string[] = [];
      for (const { key, challengeId } of list) {
        if (!w.groupBadges.has(key)) {
          w.groupBadges.set(key, { at: NOW.toISOString(), challengeId });
          created.push(key);
        }
      }
      return created;
    },
    async markSeen(userId, keys) {
      if (w.failMarkSeen) throw new Error("down");
      const seen = w.seen.get(userId) ?? new Set<string>();
      for (const key of keys) seen.add(key);
      w.seen.set(userId, seen);
    },
  };
  return { reads, awards, now: () => NOW };
}

describe("badge celebration: new, not yet shown", () => {
  it("lists a badge earned outside an activity as unseen, and not again once marked", async () => {
    const w = world();
    w.memberBadges.set(ALICE.id, new Map([["first-steps", NOW.toISOString()]]));
    const d = deps(w);
    expect(await readUnseenBadges(d, ALICE.id)).toEqual([
      { key: "first-steps", name: "Name first-steps" },
    ]);
    await d.awards.markSeen(ALICE.id, ["first-steps"]);
    expect(await readUnseenBadges(d, ALICE.id)).toEqual([]);
  });

  it("only lists the member's own badges", async () => {
    const w = world();
    w.memberBadges.set(BOB.id, new Map([["first-steps", NOW.toISOString()]]));
    expect(await readUnseenBadges(deps(w), ALICE.id)).toEqual([]);
  });

  it("skips a badge that left the active catalogue", async () => {
    const w = world({ catalogue: [] });
    w.memberBadges.set(ALICE.id, new Map([["first-steps", NOW.toISOString()]]));
    expect(await readUnseenBadges(deps(w), ALICE.id)).toEqual([]);
  });

  it("an activity save marks its own badges as seen, so the app frame does not repeat them", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    const d = deps(w);
    const result = await createBadgeEffects(d).afterChange(ALICE.id, {
      kind: "created",
      activityId: "x",
    });
    expect(result.newBadges.map((b) => b.key)).toEqual(["first-steps"]);
    expect(await readUnseenBadges(d, ALICE.id)).toEqual([]);
  });

  it("a failed mark does not lose the award or the save screen's badges", async () => {
    const w = world({ failMarkSeen: true });
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    const d = deps(w);
    const result = await createBadgeEffects(d).afterChange(ALICE.id, {
      kind: "created",
      activityId: "x",
    });
    expect(result.newBadges.map((b) => b.key)).toEqual(["first-steps"]);
    expect(w.memberBadges.get(ALICE.id)?.has("first-steps")).toBe(true);
  });
});

describe("REQ-012 badge evaluation (AC-01, AC-02, AC-03)", () => {
  it("AC-01 awards every newly true badge from one save, in one pass", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16", 1200)]);
    const result = await evaluateBadges(deps(w), ALICE.id);
    expect(result.map((b) => b.key)).toEqual(["first-steps", "molehill", "rifugio"]);
    expect(result[0]).toEqual({ key: "first-steps", name: "Name first-steps" });
    expect([...(w.memberBadges.get(ALICE.id) ?? [])].map(([k]) => k)).toEqual([
      "first-steps",
      "molehill",
      "rifugio",
    ]);
  });

  it("AC-01 awards group badges too and marks them as the group's", async () => {
    const w = world({
      group: { ascentM: 12000, minutes: 0, everyoneActive: false, challengeCompleted: false },
    });
    const result = await evaluateBadges(deps(w), ALICE.id);
    expect(result).toEqual([{ key: "group-summit-1", name: "Name group-summit-1", group: true }]);
  });

  it("AC-04 a reached challenge awards the group badge linked to that challenge", async () => {
    const w = world({
      group: { ascentM: 0, minutes: 0, everyoneActive: false, challengeCompleted: true },
      challengeId: "c-1",
    });
    await evaluateBadges(deps(w), ALICE.id);
    expect(w.groupBadges.get("champions")?.challengeId).toBe("c-1");
    expect(w.groupBadges.get("group-summit-1")).toBeUndefined();
  });

  it("links only the challenge badge to a challenge", async () => {
    const w = world({
      group: { ascentM: 10000, minutes: 0, everyoneActive: false, challengeCompleted: true },
      challengeId: "c-1",
    });
    await evaluateBadges(deps(w), ALICE.id);
    expect(w.groupBadges.get("group-summit-1")?.challengeId).toBeNull();
    expect(w.groupBadges.get("champions")?.challengeId).toBe("c-1");
  });

  it("security: a second evaluation awards nothing again (no duplicate awards)", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16", 600)]);
    await evaluateBadges(deps(w), ALICE.id);
    const calls = w.awardCalls;
    expect(await evaluateBadges(deps(w), ALICE.id)).toEqual([]);
    expect(w.awardCalls).toBe(calls);
  });

  it("security: a racing save that already created the award gets nothing to announce", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    const d = deps(w);
    const original = d.awards.awardMember;
    d.awards.awardMember = async (userId, keys) => {
      await original(userId, keys); // the other save wins
      return original(userId, keys);
    };
    expect(await evaluateBadges(d, ALICE.id)).toEqual([]);
  });

  it("AC-02 earned badges stay when the member deletes every activity", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16", 600)]);
    await evaluateBadges(deps(w), ALICE.id);
    w.sessions.set(ALICE.id, []);
    expect(await evaluateBadges(deps(w), ALICE.id)).toEqual([]);
    expect([...(w.memberBadges.get(ALICE.id) ?? [])].map(([k]) => k)).toEqual([
      "first-steps",
      "molehill",
    ]);
  });

  it("AC-05 skips an invalid catalogue row and still awards the others", async () => {
    const w = world({
      catalogue: [
        ...CATALOGUE,
        row("broken", "climbing", "ascent_total", -5, 9),
        row("odd", "climbing", "nonsense", 1, 10),
      ],
    });
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    expect((await evaluateBadges(deps(w), ALICE.id)).map((b) => b.key)).toEqual(["first-steps"]);
  });

  it("an empty or unusable catalogue awards nothing", async () => {
    const w = world({ catalogue: [] });
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    expect(await evaluateBadges(deps(w), ALICE.id)).toEqual([]);
    expect(w.awardCalls).toBe(0);
  });

  it("falls back to the key when a badge name cannot be found", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    const d = deps(w);
    d.awards.awardMember = async () => ["ghost"];
    expect(await evaluateBadges(d, ALICE.id)).toEqual([{ key: "ghost", name: "ghost" }]);
    d.awards.awardGroup = async () => ["ghost-group"];
    w.group = { ascentM: 10000, minutes: 0, everyoneActive: false, challengeCompleted: false };
    expect((await evaluateBadges(d, ALICE.id)).map((b) => b.name)).toContain("ghost-group");
  });

  it("security: a failed member read changes no state and a failed group part does not hide member awards", async () => {
    const down = world({ failMember: true, failGroup: true });
    await expect(evaluateBadges(deps(down), ALICE.id)).rejects.toThrow();
    expect(down.memberBadges.size).toBe(0);
    expect(down.groupBadges.size).toBe(0);

    const half = world({ failGroup: true });
    half.sessions.set(ALICE.id, [session("2026-12-16")]);
    expect((await evaluateBadges(deps(half), ALICE.id)).map((b) => b.key)).toEqual(["first-steps"]);
  });

  it("a failed member part does not hide group awards", async () => {
    const w = world({
      failMember: true,
      group: { ascentM: 10000, minutes: 0, everyoneActive: false, challengeCompleted: false },
    });
    expect((await evaluateBadges(deps(w), ALICE.id)).map((b) => b.key)).toEqual(["group-summit-1"]);
  });

  it("a failed award retries on the next evaluation and awards what is still missing", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    const failing = deps(w);
    failing.awards.awardMember = async () => {
      throw new Error("down");
    };
    await expect(evaluateBadges(failing, ALICE.id)).rejects.toThrow();
    expect((await evaluateBadges(deps(w), ALICE.id)).map((b) => b.key)).toEqual(["first-steps"]);
  });

  it("awards each member their own badges only", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16", 600)]);
    await evaluateBadges(deps(w), ALICE.id);
    expect(w.memberBadges.get(BOB.id)).toBeUndefined();
    expect(await evaluateBadges(deps(w), BOB.id)).toEqual([]);
  });

  it("works as the activity recalculation step", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16")]);
    const result = await createBadgeEffects(deps(w)).afterChange(ALICE.id, {
      kind: "created",
      activityId: "x",
    });
    expect(result.newBadges.map((b) => b.key)).toEqual(["first-steps"]);
  });
});

describe("REQ-012 badge shelf (FR-5.5, FR-5.6)", () => {
  it("shows the member's earned badges and teasers, from their own data only", async () => {
    const w = world();
    w.sessions.set(ALICE.id, [session("2026-12-16", 600)]);
    w.sessions.set(BOB.id, [session("2026-12-16", 5000)]);
    await evaluateBadges(deps(w), ALICE.id);
    const shelf = await readShelf(deps(w), ALICE);
    expect(shelf.earned.map((b) => b.key).sort()).toEqual(["first-steps", "molehill"]);
    expect(shelf.teasers.map((t) => t.key)).toEqual(["rifugio"]);
    expect(shelf.teasers[0]!.progress).toEqual({ current: 600, target: 1000 });
    expect(JSON.stringify(shelf)).not.toContain(BOB.id);
  });

  it("lists the group badges earned so far", async () => {
    const w = world();
    w.groupBadges.set("group-summit-1", { at: "2026-12-10T00:00:00Z", challengeId: null });
    expect((await readGroupBadges(deps(w))).map((b) => b.key)).toEqual(["group-summit-1"]);
  });

  it("fails closed when the catalogue cannot be read", async () => {
    await expect(readShelf(deps(world({ failCatalogue: true })), ALICE)).rejects.toThrow();
    await expect(readGroupBadges(deps(world({ failCatalogue: true })))).rejects.toThrow();
  });
});
