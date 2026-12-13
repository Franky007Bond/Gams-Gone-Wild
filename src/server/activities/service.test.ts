import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityDraft } from "@/domain/activity";
import type { ActivityRow } from "@/domain/records";
import {
  createActivity,
  deleteActivity,
  getOwnActivity,
  listOwnActivities,
  noEffects,
  updateActivity,
  type ActivityChange,
  type ActivityDeps,
  type ActivityEffects,
  type ActivityStore,
} from "./service";

const ALICE = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-14T10:00:00Z");
const input = { date: "2026-12-13", type: "hiking_walking", durationMinutes: "90" };

/** In-memory store that scopes every call to the member, like the Supabase adapter does. */
function memoryStore() {
  const rows = new Map<string, ActivityRow>();
  let counter = 0;
  const calls: string[] = [];
  const store: ActivityStore = {
    async insert(userId, draft: ActivityDraft, options) {
      calls.push("insert");
      counter += 1;
      const row: ActivityRow = {
        id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
        user_id: userId,
        activity_date: draft.date,
        activity_type: draft.type,
        duration_minutes: draft.durationMinutes,
        distance_km: draft.distanceKm,
        elevation_gain_m: draft.elevationGainM,
        effort: draft.effort,
        notes: draft.notes,
        imported: options.imported,
        only_totals: draft.onlyTotals,
        created_at: NOW.toISOString(),
        updated_at: NOW.toISOString(),
      };
      rows.set(row.id, row);
      return row;
    },
    async update(userId, id, draft) {
      calls.push("update");
      const row = rows.get(id);
      if (!row || row.user_id !== userId) return null;
      const next: ActivityRow = {
        ...row,
        activity_date: draft.date,
        activity_type: draft.type,
        duration_minutes: draft.durationMinutes,
        distance_km: draft.distanceKm,
        elevation_gain_m: draft.elevationGainM,
        effort: draft.effort,
        notes: draft.notes,
        only_totals: draft.onlyTotals,
      };
      rows.set(id, next);
      return next;
    },
    async remove(userId, id) {
      calls.push("remove");
      const row = rows.get(id);
      if (!row || row.user_id !== userId) return false;
      return rows.delete(id);
    },
    async get(userId, id) {
      const row = rows.get(id);
      return row && row.user_id === userId ? row : null;
    },
    async listOwn(userId) {
      return [...rows.values()].filter((row) => row.user_id === userId).reverse();
    },
  };
  return { store, rows, calls };
}

let memory: ReturnType<typeof memoryStore>;
let order: string[];
let effects: ActivityEffects;
let deps: ActivityDeps;

beforeEach(() => {
  memory = memoryStore();
  order = [];
  effects = {
    afterChange: vi.fn(async (_userId: string, change: ActivityChange) => {
      order.push(`recalculate:${change.kind}`);
      return { newBadges: [] };
    }),
  };
  deps = { store: memory.store, effects, now: () => NOW };
});

async function saved() {
  const result = await createActivity(deps, ALICE, input);
  if (result.status !== "saved") throw new Error("setup failed");
  return result.activity;
}

describe("REQ-007 create (AC-01, AC-02)", () => {
  it("AC-01 persists date, type, duration, optional fields, visibility, and ownership", async () => {
    const result = await createActivity(deps, ALICE, {
      ...input,
      distanceKm: "12.34",
      elevationGainM: "640",
      effort: "6",
      notes: "Steep but lovely",
      onlyTotals: "on",
    });
    expect(result).toMatchObject({
      status: "saved",
      activity: {
        date: "2026-12-13",
        type: "hiking_walking",
        durationMinutes: 90,
        distanceKm: 12.3,
        elevationGainM: 640,
        effort: 6,
        notes: "Steep but lovely",
        onlyTotals: true,
        imported: false,
      },
    });
    const [row] = [...memory.rows.values()];
    expect(row?.user_id).toBe(ALICE.id);
  });

  it("AC-02 uses effort 5 for training load and marks it estimated when effort is missing", async () => {
    const activity = await saved();
    expect(activity).toMatchObject({ effort: null, effortForLoad: 5, effortEstimated: true });
  });

  it("AC-02 does not mark an entered effort as estimated", async () => {
    const result = await createActivity(deps, ALICE, { ...input, effort: "8" });
    expect(result).toMatchObject({
      activity: { effort: 8, effortForLoad: 8, effortEstimated: false },
    });
  });

  it("SC-002 takes ownership from the verified member, never from the input", async () => {
    await createActivity(deps, ALICE, {
      ...input,
      userId: BOB.id,
      user_id: BOB.id,
      imported: true,
    });
    const [row] = [...memory.rows.values()];
    expect(row).toMatchObject({ user_id: ALICE.id, imported: false });
  });

  it("returns field errors and stores nothing for invalid input", async () => {
    const result = await createActivity(deps, ALICE, { ...input, durationMinutes: "0" });
    expect(result).toEqual({ status: "invalid", errors: { durationMinutes: "out_of_range" } });
    expect(memory.calls).toEqual([]);
    expect(effects.afterChange).not.toHaveBeenCalled();
  });

  it("validates dates against the server clock, not the browser", async () => {
    const result = await createActivity(deps, ALICE, { ...input, date: "2027-01-31" });
    expect(result).toEqual({ status: "invalid", errors: { date: "future_date" } });
  });

  it("FR-2.17 returns the saved activity and the badges that save earned", async () => {
    effects.afterChange = vi.fn(async () => ({
      newBadges: [{ key: "first_steps", name: "First Steps" }],
    }));
    const result = await createActivity(deps, ALICE, input);
    expect(result).toMatchObject({
      status: "saved",
      newBadges: [{ key: "first_steps", name: "First Steps" }],
    });
  });

  it("fails closed with a friendly status when persistence fails", async () => {
    deps.store = {
      ...memory.store,
      insert: async () => {
        throw new Error("db down: secret detail");
      },
    };
    expect(await createActivity(deps, ALICE, input)).toEqual({ status: "unavailable" });
    expect(effects.afterChange).not.toHaveBeenCalled();
  });

  it("keeps the saved activity when the recalculation step fails", async () => {
    effects.afterChange = vi.fn(async () => {
      throw new Error("badge engine down");
    });
    const result = await createActivity(deps, ALICE, input);
    expect(result).toMatchObject({ status: "saved", newBadges: [] });
    expect(memory.rows.size).toBe(1);
  });

  it("has a default recalculation step that awards nothing until the badge engine exists", async () => {
    expect(await noEffects.afterChange(ALICE.id, { kind: "created", activityId: "x" })).toEqual({
      newBadges: [],
    });
  });
});

describe("REQ-007 edit and delete (AC-03)", () => {
  it("AC-03 recalculates before an edit returns", async () => {
    const activity = await saved();
    order.length = 0;
    const result = await updateActivity(deps, ALICE, activity.id, {
      ...input,
      durationMinutes: "120",
    });
    order.push("returned");
    expect(result).toMatchObject({ status: "saved", activity: { durationMinutes: 120 } });
    expect(order).toEqual(["recalculate:updated", "returned"]);
    expect(effects.afterChange).toHaveBeenLastCalledWith(ALICE.id, {
      kind: "updated",
      activityId: activity.id,
    });
  });

  it("AC-03 recalculates before a delete returns", async () => {
    const activity = await saved();
    order.length = 0;
    const result = await deleteActivity(deps, ALICE, { id: activity.id, confirmed: true });
    order.push("returned");
    expect(result).toEqual({ status: "deleted" });
    expect(order).toEqual(["recalculate:deleted", "returned"]);
    expect(memory.rows.size).toBe(0);
  });

  it("AC-03 a failed recalculation does not undo a confirmed delete", async () => {
    const activity = await saved();
    effects.afterChange = vi.fn(async () => {
      throw new Error("down");
    });
    expect(await deleteActivity(deps, ALICE, { id: activity.id, confirmed: true })).toEqual({
      status: "deleted",
    });
  });

  it("FR-2.15 editing keeps the imported marker", async () => {
    const imported = await memory.store.insert(
      ALICE.id,
      {
        date: "2026-12-12",
        type: "cycling",
        durationMinutes: 60,
        distanceKm: null,
        elevationGainM: null,
        effort: null,
        notes: null,
        onlyTotals: false,
      },
      { imported: true },
    );
    const result = await updateActivity(deps, ALICE, imported.id, { ...input, type: "cycling" });
    expect(result).toMatchObject({ status: "saved", activity: { imported: true } });
  });

  it("edit returns field errors for invalid input without touching the store", async () => {
    const activity = await saved();
    memory.calls.length = 0;
    expect(await updateActivity(deps, ALICE, activity.id, { ...input, type: "nope" })).toEqual({
      status: "invalid",
      errors: { type: "invalid" },
    });
    expect(memory.calls).toEqual([]);
  });

  it("edit and delete fail closed when persistence fails", async () => {
    const activity = await saved();
    deps.store = {
      ...memory.store,
      update: async () => {
        throw new Error("down");
      },
      remove: async () => {
        throw new Error("down");
      },
    };
    expect(await updateActivity(deps, ALICE, activity.id, input)).toEqual({
      status: "unavailable",
    });
    expect(await deleteActivity(deps, ALICE, { id: activity.id, confirmed: true })).toEqual({
      status: "unavailable",
    });
  });
});

describe("REQ-007 ownership (AC-04)", () => {
  it("AC-04 another member cannot edit the activity, and nothing changes", async () => {
    const activity = await saved();
    const result = await updateActivity(deps, BOB, activity.id, { ...input, durationMinutes: "5" });
    expect(result).toEqual({ status: "not_found" });
    expect((await getOwnActivity(deps, ALICE, activity.id))?.durationMinutes).toBe(90);
    expect(effects.afterChange).toHaveBeenCalledTimes(1); // only the original save
  });

  it("AC-04 another member cannot delete the activity, and nothing changes", async () => {
    const activity = await saved();
    const result = await deleteActivity(deps, BOB, { id: activity.id, confirmed: true });
    expect(result).toEqual({ status: "not_found" });
    expect(memory.rows.size).toBe(1);
  });

  it("AC-04 a forged owner in the edit input does not move or unlock the activity", async () => {
    const activity = await saved();
    const result = await updateActivity(deps, BOB, activity.id, {
      ...input,
      userId: ALICE.id,
      user_id: ALICE.id,
    });
    expect(result).toEqual({ status: "not_found" });
    expect(memory.rows.get(activity.id)?.user_id).toBe(ALICE.id);
  });

  it("AC-04 another member cannot read the activity or see it in their list", async () => {
    const activity = await saved();
    expect(await getOwnActivity(deps, BOB, activity.id)).toBeNull();
    expect(await listOwnActivities(deps, BOB)).toEqual([]);
    expect(await listOwnActivities(deps, ALICE)).toHaveLength(1);
  });

  it("answers an unknown or malformed id the same way as someone else's activity", async () => {
    for (const id of ["nope", "", undefined, "00000000-0000-4000-8000-999999999999"]) {
      expect(await updateActivity(deps, ALICE, id, input)).toEqual({ status: "not_found" });
      expect(await deleteActivity(deps, ALICE, { id, confirmed: true })).toEqual({
        status: "not_found",
      });
      expect(await getOwnActivity(deps, ALICE, id)).toBeNull();
    }
  });
});

describe("REQ-007 confirm before delete (AC-05)", () => {
  it("AC-05 does not delete without confirmation", async () => {
    const activity = await saved();
    for (const confirmed of [false, undefined, null, "yes", "true", 1]) {
      expect(await deleteActivity(deps, ALICE, { id: activity.id, confirmed })).toEqual({
        status: "confirmation_required",
      });
    }
    expect(memory.rows.size).toBe(1);
    expect(memory.calls).not.toContain("remove");
  });

  it("AC-05 deletes once the member has confirmed", async () => {
    const activity = await saved();
    expect(await deleteActivity(deps, ALICE, { id: activity.id, confirmed: true })).toEqual({
      status: "deleted",
    });
    expect(await getOwnActivity(deps, ALICE, activity.id)).toBeNull();
  });
});

describe("REQ-007 reads", () => {
  it("returns the member's own activities as views, newest first", async () => {
    await createActivity(deps, ALICE, { ...input, date: "2026-12-10" });
    await createActivity(deps, ALICE, { ...input, date: "2026-12-12" });
    const list = await listOwnActivities(deps, ALICE);
    expect(list.map((a) => a.date)).toEqual(["2026-12-12", "2026-12-10"]);
    for (const view of list) {
      expect(Object.keys(view)).not.toContain("user_id");
      expect(Object.keys(view)).not.toContain("userId");
    }
  });
});
