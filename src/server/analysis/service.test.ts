import { describe, expect, it, vi } from "vitest";
import type { ActivityRow, GroupWeeklyAverageRow } from "@/domain/records";
import { readAnalysis, setGroupComparison, type AnalysisStore } from "./service";

const ALICE = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-16T10:00:00Z");

function row(userId: string, date: string, minutes: number, effort: number | null): ActivityRow {
  return {
    id: `00000000-0000-4000-8000-${Math.abs(date.length * minutes + (effort ?? 0))
      .toString()
      .padStart(12, "0")}`,
    user_id: userId,
    activity_date: date,
    activity_type: "hiking_walking",
    duration_minutes: minutes,
    distance_km: null,
    elevation_gain_m: null,
    effort,
    notes: "private note",
    imported: false,
    only_totals: false,
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
  };
}

/** In-memory store that scopes every read to the member, like the Supabase adapter. */
function memoryStore(options: {
  rows: ActivityRow[];
  comparison?: Record<string, boolean>;
  averages?: GroupWeeklyAverageRow[];
  averagesFail?: boolean;
}) {
  const comparison = { ...options.comparison };
  const groupWeeklyAverages = vi.fn(async (from: string, to: string) => {
    void from;
    void to;
    if (options.averagesFail) throw new Error("down");
    return options.averages ?? [];
  });
  const store: AnalysisStore = {
    async listOwnActivities(userId) {
      return options.rows.filter((r) => r.user_id === userId);
    },
    async getGroupComparison(userId) {
      return comparison[userId] === true;
    },
    async setGroupComparison(userId, enabled) {
      comparison[userId] = enabled;
    },
    groupWeeklyAverages,
  };
  return { store, groupWeeklyAverages, comparison };
}

const deps = (store: AnalysisStore) => ({ store, now: () => NOW });

describe("readAnalysis", () => {
  it("AC-01 builds the analysis from the member's own activities only", async () => {
    const { store } = memoryStore({
      rows: [row(ALICE.id, "2026-12-15", 60, 5), row(BOB.id, "2026-12-15", 600, 9)],
    });
    const view = await readAnalysis(deps(store), ALICE, "7d");
    expect(view.totals.sessions).toBe(1);
    expect(view.totals.minutes).toBe(60);
    expect(view.load.currentLoad).toBe(300);
  });

  it("SC-003 the result carries no notes, ids, or other members' data", async () => {
    const { store } = memoryStore({ rows: [row(ALICE.id, "2026-12-15", 60, null)] });
    const view = await readAnalysis(deps(store), ALICE, "4w");
    const json = JSON.stringify(view);
    expect(json).not.toContain("private note");
    expect(json).not.toContain(ALICE.id);
    expect(view.load.estimated).toBe(true);
  });

  it("falls back to the default range for an unknown value", async () => {
    const { store } = memoryStore({ rows: [] });
    expect((await readAnalysis(deps(store), ALICE, "forged")).range).toBe("7d");
    expect((await readAnalysis(deps(store), ALICE, "all")).range).toBe("all");
  });

  it("AC-05 does not ask for group data unless the member turned the comparison on", async () => {
    const { store, groupWeeklyAverages } = memoryStore({ rows: [] });
    const view = await readAnalysis(deps(store), ALICE, "7d");
    expect(view.comparison).toBeNull();
    expect(groupWeeklyAverages).not.toHaveBeenCalled();
  });

  it("AC-05 asks for whole weeks and passes on averages only", async () => {
    const { store, groupWeeklyAverages } = memoryStore({
      rows: [row(ALICE.id, "2026-12-15", 60, 5)],
      comparison: { [ALICE.id]: true },
      averages: [
        {
          week_start: "2026-12-14",
          avg_minutes: "100.4",
          avg_distance_km: 8.26,
          avg_ascent_m: "399.6",
          avg_load: 512.2,
        },
      ],
    });
    const view = await readAnalysis(deps(store), ALICE, "7d");
    expect(groupWeeklyAverages).toHaveBeenCalledWith("2026-12-07", "2026-12-20");
    expect(view.comparison?.weeks.find((w) => w.weekStart === "2026-12-14")?.group).toEqual({
      minutes: 100,
      distanceKm: 8.3,
      ascentM: 400,
      load: 512,
    });
  });

  it("AC-05 keeps the member's own analysis when the group read fails", async () => {
    const { store } = memoryStore({
      rows: [row(ALICE.id, "2026-12-15", 60, 5)],
      comparison: { [ALICE.id]: true },
      averagesFail: true,
    });
    const view = await readAnalysis(deps(store), ALICE, "7d");
    expect(view.totals.sessions).toBe(1);
    expect(view.comparison?.available).toBe(false);
  });

  it("fails when the member's own activities cannot be read", async () => {
    const { store } = memoryStore({ rows: [] });
    store.listOwnActivities = async () => {
      throw new Error("down");
    };
    await expect(readAnalysis(deps(store), ALICE, "7d")).rejects.toThrow();
  });
});

describe("setGroupComparison", () => {
  it("saves the member's own flag and nobody else's", async () => {
    const { store, comparison } = memoryStore({ rows: [] });
    expect(await setGroupComparison(deps(store), ALICE, "on")).toEqual({
      status: "saved",
      enabled: true,
    });
    expect(comparison).toEqual({ [ALICE.id]: true });
    expect(await setGroupComparison(deps(store), ALICE, null)).toEqual({
      status: "saved",
      enabled: false,
    });
    expect(comparison[BOB.id]).toBeUndefined();
  });

  it("accepts only an explicit on value", async () => {
    const { store } = memoryStore({ rows: [] });
    expect(await setGroupComparison(deps(store), ALICE, true)).toMatchObject({ enabled: true });
    expect(await setGroupComparison(deps(store), ALICE, "true")).toMatchObject({ enabled: true });
    expect(await setGroupComparison(deps(store), ALICE, "yes please")).toMatchObject({
      enabled: false,
    });
  });

  it("reports unavailable when the save fails", async () => {
    const { store } = memoryStore({ rows: [] });
    store.setGroupComparison = async () => {
      throw new Error("down");
    };
    expect(await setGroupComparison(deps(store), ALICE, "on")).toEqual({ status: "unavailable" });
  });
});
