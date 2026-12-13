import { beforeEach, describe, expect, it } from "vitest";
import type { GoalDraft } from "@/domain/goals";
import type { ActivityRow, GoalRow } from "@/domain/records";
import { combineEffects, noEffects } from "@/server/activities/service";
import {
  createGoalEffects,
  pauseGoal,
  readGoals,
  removeGoal,
  saveGoal,
  type GoalDeps,
  type GoalStore,
} from "./service";

const ALICE = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
// Wednesday; the week runs Monday 2026-12-14 to Sunday 2026-12-20.
const NOW = new Date("2026-12-16T10:00:00Z");
const WEEK = "2026-12-14";

function activity(userId: string, date: string, minutes: number, n: number): ActivityRow {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    user_id: userId,
    activity_date: date,
    activity_type: "hiking_walking",
    duration_minutes: minutes,
    distance_km: null,
    elevation_gain_m: null,
    effort: null,
    notes: null,
    imported: false,
    only_totals: false,
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
  };
}

/** In-memory store that scopes every call to the member, like the Supabase adapter does. */
function memoryStore() {
  const goals = new Map<string, GoalRow>();
  const activities: ActivityRow[] = [];
  let counter = 0;
  const log: string[] = [];
  const store: GoalStore = {
    async list(userId) {
      return [...goals.values()].filter((g) => g.user_id === userId);
    },
    async upsert(userId, draft: GoalDraft) {
      log.push("upsert");
      const existing = [...goals.values()].find(
        (g) => g.user_id === userId && g.metric === draft.metric,
      );
      if (existing) {
        const next = { ...existing, target: draft.target };
        goals.set(existing.id, next);
        return next;
      }
      counter += 1;
      const row: GoalRow = {
        id: `44444444-4444-4444-8444-${String(counter).padStart(12, "0")}`,
        user_id: userId,
        metric: draft.metric,
        target: draft.target,
        paused: false,
        milestone_week: null,
        milestone_level: 0,
        created_at: NOW.toISOString(),
        updated_at: NOW.toISOString(),
      };
      goals.set(row.id, row);
      return row;
    },
    async setPaused(userId, id, paused) {
      const row = goals.get(id);
      if (!row || row.user_id !== userId) return null;
      const next = { ...row, paused };
      goals.set(id, next);
      return next;
    },
    async remove(userId, id) {
      log.push("remove");
      const row = goals.get(id);
      if (!row || row.user_id !== userId) return false;
      return goals.delete(id);
    },
    async setMilestone(userId, id, week, level) {
      const row = goals.get(id);
      if (row && row.user_id === userId) {
        goals.set(id, { ...row, milestone_week: week, milestone_level: level });
      }
    },
    async claimMilestone(userId, id, week, level) {
      const row = goals.get(id);
      if (!row || row.user_id !== userId) return false;
      if (row.milestone_week === week && row.milestone_level >= level) return false;
      goals.set(id, { ...row, milestone_week: week, milestone_level: level });
      return true;
    },
    async listOwnActivities(userId) {
      return activities.filter((a) => a.user_id === userId);
    },
  };
  return { store, goals, activities, log };
}

let memory: ReturnType<typeof memoryStore>;
let deps: GoalDeps;

beforeEach(() => {
  memory = memoryStore();
  deps = { store: memory.store, now: () => NOW };
});

function log(userId: string, date: string, minutes: number) {
  memory.activities.push(activity(userId, date, minutes, memory.activities.length + 1));
}

async function setGoal(metric: string, target: string, member = ALICE) {
  const result = await saveGoal(deps, member, { metric, target });
  if (result.status !== "saved") throw new Error("setup failed");
  return result.goal;
}

describe("REQ-011 goal commands", () => {
  it("FR-4.15 lets a member set several goals, one per metric", async () => {
    await setGoal("hours", "4");
    await setGoal("sessions", "3");
    const view = await readGoals(deps, ALICE);
    expect(view.goals.map((g) => g.metric)).toEqual(["hours", "sessions"]);
    expect(view.weekStart).toBe(WEEK);
  });

  it("returns field errors and stores nothing for invalid input", async () => {
    expect(await saveGoal(deps, ALICE, { metric: "steps", target: "3" })).toEqual({
      status: "invalid",
      errors: { metric: "invalid" },
    });
    expect(memory.log).toEqual([]);
  });

  it("SC-001 takes ownership from the verified member, never from the input", async () => {
    await saveGoal(deps, ALICE, {
      metric: "hours",
      target: "3",
      userId: BOB.id,
      user_id: BOB.id,
      paused: true,
    });
    const [row] = [...memory.goals.values()];
    expect(row).toMatchObject({ user_id: ALICE.id, paused: false });
  });

  it("fails closed with a friendly status when persistence fails", async () => {
    deps.store = {
      ...memory.store,
      upsert: async () => {
        throw new Error("db down: secret detail");
      },
    };
    expect(await saveGoal(deps, ALICE, { metric: "hours", target: "3" })).toEqual({
      status: "unavailable",
    });
    deps.store = {
      ...memory.store,
      setPaused: async () => {
        throw new Error("db down");
      },
      remove: async () => {
        throw new Error("db down");
      },
    };
    const id = "44444444-4444-4444-8444-000000000001";
    expect(await pauseGoal(deps, ALICE, id, "yes")).toEqual({ status: "unavailable" });
    expect(await removeGoal(deps, ALICE, id)).toEqual({ status: "unavailable" });
  });

  it("still reports a saved goal when recording the starting point fails", async () => {
    deps.store = {
      ...memory.store,
      setMilestone: async () => {
        throw new Error("db down");
      },
    };
    const result = await saveGoal(deps, ALICE, { metric: "hours", target: "3" });
    expect(result.status).toBe("saved");
  });

  it("reports unavailable when the goal was stored but its progress cannot be read", async () => {
    deps.store = {
      ...memory.store,
      listOwnActivities: async () => {
        throw new Error("db down");
      },
    };
    expect(await saveGoal(deps, ALICE, { metric: "hours", target: "3" })).toEqual({
      status: "unavailable",
    });
  });

  it("SC-001 wrong-member access: another member's goal cannot be paused, removed, or read", async () => {
    const goal = await setGoal("hours", "4", ALICE);
    expect(await pauseGoal(deps, BOB, goal.id, "yes")).toEqual({ status: "not_found" });
    expect(await removeGoal(deps, BOB, goal.id)).toEqual({ status: "not_found" });
    expect(memory.goals.get(goal.id)).toMatchObject({ paused: false });
    expect((await readGoals(deps, BOB)).goals).toEqual([]);
  });

  it("SC-002 forged goal ids are refused before any lookup", async () => {
    for (const id of ["", "1 or 1=1", "../x", 42, null, undefined, {}]) {
      expect(await pauseGoal(deps, ALICE, id, "yes")).toEqual({ status: "not_found" });
      expect(await removeGoal(deps, ALICE, id)).toEqual({ status: "not_found" });
    }
    expect(memory.log).toEqual([]);
  });

  it("returns only view models: no owner id or row fields", async () => {
    await setGoal("hours", "4");
    const view = await readGoals(deps, ALICE);
    for (const goal of view.goals) {
      expect(goal).not.toHaveProperty("user_id");
      expect(goal).not.toHaveProperty("milestone_level");
    }
  });
});

describe("REQ-011 AC-03 change, pause, and remove", () => {
  it("AC-03 changing a target keeps the goal and its activity data, and uses the new target at once", async () => {
    log(ALICE.id, "2026-12-15", 120);
    const first = await setGoal("hours", "8");
    expect(first).toMatchObject({ percent: 25 });
    const changed = await setGoal("hours", "2");
    expect(changed).toMatchObject({ id: first.id, target: 2, percent: 100 });
    expect(memory.goals.size).toBe(1);
    expect(memory.activities).toHaveLength(1);
  });

  it("AC-03 pausing keeps the goal and the activities, and a pause survives a target change", async () => {
    log(ALICE.id, "2026-12-15", 60);
    const goal = await setGoal("hours", "4");
    expect(await pauseGoal(deps, ALICE, goal.id, "yes")).toEqual({ status: "done" });
    expect((await readGoals(deps, ALICE)).goals[0]).toMatchObject({ paused: true, level: 0 });
    await setGoal("hours", "5");
    expect((await readGoals(deps, ALICE)).goals[0]).toMatchObject({ paused: true, target: 5 });
    expect(memory.activities).toHaveLength(1);
  });

  it("AC-03 resuming makes the goal count again", async () => {
    log(ALICE.id, "2026-12-15", 60);
    const goal = await setGoal("hours", "4");
    await pauseGoal(deps, ALICE, goal.id, true);
    expect(await pauseGoal(deps, ALICE, goal.id, "no")).toEqual({ status: "done" });
    expect((await readGoals(deps, ALICE)).goals[0]).toMatchObject({ paused: false, percent: 25 });
  });

  it("AC-03 removing deletes only the goal; activities are unchanged", async () => {
    log(ALICE.id, "2026-12-15", 60);
    const goal = await setGoal("hours", "4");
    expect(await removeGoal(deps, ALICE, goal.id)).toEqual({ status: "done" });
    expect((await readGoals(deps, ALICE)).goals).toEqual([]);
    expect(memory.activities).toHaveLength(1);
    expect(await removeGoal(deps, ALICE, goal.id)).toEqual({ status: "not_found" });
  });

  it("AC-03 pausing a goal that does not exist reports not found", async () => {
    expect(await pauseGoal(deps, ALICE, "44444444-4444-4444-8444-000000000099", "yes")).toEqual({
      status: "not_found",
    });
  });
});

describe("REQ-011 AC-02 reactions are shown once per milestone", () => {
  const effects = () => createGoalEffects(deps);
  const change = { kind: "created", activityId: "x" } as const;

  it("AC-02 returns the 50% reaction when a save reaches half, and not again on the next save", async () => {
    const goal = await setGoal("hours", "4");
    log(ALICE.id, "2026-12-15", 120);
    const first = await effects().afterChange(ALICE.id, change);
    expect(first.goalReactions).toEqual([{ goalId: goal.id, metric: "hours", milestone: "half" }]);
    log(ALICE.id, "2026-12-16", 10);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
  });

  it("AC-02 returns reached, then exceeded, each once", async () => {
    const goal = await setGoal("hours", "4");
    log(ALICE.id, "2026-12-15", 240);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([
      { goalId: goal.id, metric: "hours", milestone: "reached" },
    ]);
    log(ALICE.id, "2026-12-16", 30);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([
      { goalId: goal.id, metric: "hours", milestone: "exceeded" },
    ]);
    log(ALICE.id, "2026-12-17", 30);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
  });

  it("AC-02 a save that jumps several milestones shows only the highest one", async () => {
    await setGoal("hours", "2");
    log(ALICE.id, "2026-12-15", 300);
    const { goalReactions } = await effects().afterChange(ALICE.id, change);
    expect(goalReactions).toHaveLength(1);
    expect(goalReactions?.[0]?.milestone).toBe("exceeded");
  });

  it("AC-02 deleting back below a milestone and logging again does not repeat the reaction", async () => {
    await setGoal("hours", "4");
    log(ALICE.id, "2026-12-15", 240);
    await effects().afterChange(ALICE.id, change);
    memory.activities.length = 0; // the session was deleted
    expect(
      (await effects().afterChange(ALICE.id, { kind: "deleted", activityId: "x" })).goalReactions,
    ).toEqual([]);
    log(ALICE.id, "2026-12-16", 240);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
  });

  it("AC-02 two saves racing each other cannot both announce the same milestone", async () => {
    await setGoal("hours", "4");
    log(ALICE.id, "2026-12-15", 240);
    const [a, b] = await Promise.all([
      effects().afterChange(ALICE.id, change),
      effects().afterChange(ALICE.id, change),
    ]);
    expect((a.goalReactions?.length ?? 0) + (b.goalReactions?.length ?? 0)).toBe(1);
  });

  it("AC-02 a new week starts again from nothing", async () => {
    await setGoal("hours", "4");
    log(ALICE.id, "2026-12-15", 240);
    await effects().afterChange(ALICE.id, change);
    deps.now = () => new Date("2026-12-22T10:00:00Z"); // the following Tuesday
    log(ALICE.id, "2026-12-22", 120);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([
      expect.objectContaining({ milestone: "half" }),
    ]);
  });

  it("AC-03 a paused goal gives no reaction", async () => {
    const goal = await setGoal("hours", "4");
    await pauseGoal(deps, ALICE, goal.id, "yes");
    log(ALICE.id, "2026-12-15", 240);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
  });

  it("AC-03 resuming or changing a goal does not announce progress made before", async () => {
    log(ALICE.id, "2026-12-15", 240);
    const goal = await setGoal("hours", "4"); // already reached when set
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
    await pauseGoal(deps, ALICE, goal.id, "yes");
    await pauseGoal(deps, ALICE, goal.id, "no");
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
    await setGoal("hours", "2"); // lowering the target past the current progress
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
    log(ALICE.id, "2026-12-16", 120); // more progress, but already at the top level: quiet
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
  });

  it("AC-04 a goal that is not reached produces no reaction and no message of any kind", async () => {
    await setGoal("hours", "40");
    log(ALICE.id, "2026-12-15", 30);
    expect(await effects().afterChange(ALICE.id, change)).toEqual({
      newBadges: [],
      goalReactions: [],
    });
  });

  it("returns nothing, without reading activities, for a member with no goals", async () => {
    log(ALICE.id, "2026-12-15", 600);
    expect(await effects().afterChange(ALICE.id, change)).toEqual({
      newBadges: [],
      goalReactions: [],
    });
  });

  it("SC-001 reacts only to the member's own goals and activities", async () => {
    await setGoal("hours", "4", ALICE);
    log(BOB.id, "2026-12-15", 600);
    expect((await effects().afterChange(BOB.id, change)).goalReactions).toEqual([]);
    expect((await effects().afterChange(ALICE.id, change)).goalReactions).toEqual([]);
  });

  it("skips a reaction another request already claimed", async () => {
    const goal = await setGoal("hours", "4");
    log(ALICE.id, "2026-12-15", 240);
    deps.store = { ...memory.store, claimMilestone: async () => false };
    expect((await createGoalEffects(deps).afterChange(ALICE.id, change)).goalReactions).toEqual([]);
    expect(memory.goals.get(goal.id)?.milestone_level).toBe(0);
  });
});

describe("combineEffects", () => {
  const change = { kind: "created", activityId: "x" } as const;

  it("merges what each step returns and keeps going when one step fails", async () => {
    const combined = combineEffects(
      {
        afterChange: async () => {
          throw new Error("badge engine down");
        },
      },
      {
        afterChange: async () => ({
          newBadges: [{ key: "k", name: "K" }],
          goalReactions: [{ goalId: "g", metric: "hours", milestone: "half" }],
        }),
      },
      noEffects,
    );
    expect(await combined.afterChange("u", change)).toEqual({
      newBadges: [{ key: "k", name: "K" }],
      goalReactions: [{ goalId: "g", metric: "hours", milestone: "half" }],
    });
  });
});
