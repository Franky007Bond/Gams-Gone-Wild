import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityDraft } from "@/domain/activity";
import type { ActivityRow } from "@/domain/records";
import {
  createActivity,
  createImportedActivity,
  type ActivityDeps,
  type ActivityStore,
} from "./service";

const ALICE = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-14T10:00:00Z");
const summary = {
  date: "2026-12-13",
  type: "running",
  durationMinutes: "45",
  distanceKm: "8.2",
  elevationGainM: "120",
};

/** In-memory store scoped per member, like the Supabase adapter (FR-2.13). */
function memoryStore() {
  const rows: ActivityRow[] = [];
  const insert = vi.fn(
    async (userId: string, draft: ActivityDraft, options: { imported: boolean }) => {
      const row: ActivityRow = {
        id: `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, "0")}`,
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
      rows.push(row);
      return row;
    },
  );
  const store: ActivityStore = {
    insert,
    update: async () => null,
    remove: async () => false,
    get: async () => null,
    listOwn: async (userId) => rows.filter((row) => row.user_id === userId),
  };
  return { store, rows, insert };
}

let memory: ReturnType<typeof memoryStore>;
let deps: ActivityDeps;

beforeEach(() => {
  memory = memoryStore();
  deps = {
    store: memory.store,
    effects: { afterChange: vi.fn(async () => ({ newBadges: [] })) },
    now: () => NOW,
  };
});

describe("REQ-009 import save (AC-01, AC-02)", () => {
  it("AC-01 saves the edited summary values as an imported activity", async () => {
    const result = await createImportedActivity(
      deps,
      ALICE,
      { ...summary, durationMinutes: "50" },
      false,
    );
    expect(result).toMatchObject({
      status: "saved",
      activity: {
        date: "2026-12-13",
        type: "running",
        durationMinutes: 50,
        distanceKm: 8.2,
        imported: true,
      },
    });
    expect(memory.insert).toHaveBeenCalledWith(ALICE.id, expect.anything(), { imported: true });
  });

  it("AC-02 keeps member-entered effort and notes", async () => {
    const result = await createImportedActivity(
      deps,
      ALICE,
      { ...summary, effort: "7", notes: "Felt strong" },
      false,
    );
    expect(result).toMatchObject({
      status: "saved",
      activity: { effort: 7, effortEstimated: false, notes: "Felt strong" },
    });
  });

  it("AC-02 counts effort as 5 and marks it estimated when the member leaves it out", async () => {
    const result = await createImportedActivity(deps, ALICE, summary, false);
    expect(result).toMatchObject({
      status: "saved",
      activity: { effort: null, effortForLoad: 5, effortEstimated: true },
    });
  });

  it("AC-01 rejects invalid numbers and unsafe text without storing anything", async () => {
    for (const bad of [
      { durationMinutes: "-5" },
      { durationMinutes: "0" },
      { distanceKm: "abc" },
      { elevationGainM: "1e9" },
      { effort: "11" },
      { notes: "bad\u0000note" },
      { date: "2026-02-30" },
    ]) {
      const result = await createImportedActivity(deps, ALICE, { ...summary, ...bad }, false);
      expect(result.status).toBe("invalid");
    }
    expect(memory.insert).not.toHaveBeenCalled();
  });

  it("ignores a forged owner or imported flag in the input", async () => {
    await createImportedActivity(
      deps,
      ALICE,
      { ...summary, userId: BOB.id, imported: false },
      false,
    );
    expect(memory.rows[0]).toMatchObject({ user_id: ALICE.id, imported: true });
  });

  it("reports unavailable when persistence fails", async () => {
    memory.insert.mockRejectedValueOnce(new Error("db down"));
    expect(await createImportedActivity(deps, ALICE, summary, false)).toEqual({
      status: "unavailable",
    });
  });
});

describe("REQ-009 duplicate warning (AC-03)", () => {
  it("AC-03 warns before saving when the member already has the same date, duration, and distance", async () => {
    await createImportedActivity(deps, ALICE, summary, false);
    memory.insert.mockClear();
    expect(await createImportedActivity(deps, ALICE, summary, false)).toEqual({
      status: "possible_duplicate",
    });
    expect(memory.insert).not.toHaveBeenCalled();
  });

  it("AC-03 also matches a manually logged activity", async () => {
    await createActivity(deps, ALICE, summary);
    expect(await createImportedActivity(deps, ALICE, summary, false)).toEqual({
      status: "possible_duplicate",
    });
  });

  it("AC-03 saves after the member confirms the warning", async () => {
    await createImportedActivity(deps, ALICE, summary, false);
    const result = await createImportedActivity(deps, ALICE, summary, true);
    expect(result.status).toBe("saved");
    expect(memory.rows).toHaveLength(2);
  });

  it("AC-03 does not warn when one of the three values differs", async () => {
    await createImportedActivity(deps, ALICE, summary, false);
    for (const change of [
      { date: "2026-12-12" },
      { durationMinutes: "46" },
      { distanceKm: "8.3" },
    ]) {
      const result = await createImportedActivity(deps, ALICE, { ...summary, ...change }, false);
      expect(result.status).toBe("saved");
    }
  });

  it("security: another member's matching activity neither triggers nor reveals a warning", async () => {
    await createImportedActivity(deps, BOB, summary, false);
    const result = await createImportedActivity(deps, ALICE, summary, false);
    expect(result.status).toBe("saved");
    expect(memory.rows.filter((row) => row.user_id === ALICE.id)).toHaveLength(1);
  });

  it("fails closed when the duplicate check cannot read", async () => {
    memory.store.listOwn = async () => {
      throw new Error("db down");
    };
    expect(await createImportedActivity(deps, ALICE, summary, false)).toEqual({
      status: "unavailable",
    });
    expect(memory.insert).not.toHaveBeenCalled();
  });

  it("a manual save never runs the duplicate check and is not marked imported", async () => {
    await createActivity(deps, ALICE, summary);
    const result = await createActivity(deps, ALICE, summary);
    expect(result).toMatchObject({ status: "saved", activity: { imported: false } });
  });
});
