import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "a", value: "b", path: "/" }]),
  set: vi.fn(),
}));
const requireMember = vi.hoisted(() => vi.fn());
const getCurrentMember = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  list: vi.fn(),
  upsert: vi.fn(),
  setPaused: vi.fn(),
  remove: vi.fn(),
  setMilestone: vi.fn(),
  claimMilestone: vi.fn(),
  listOwnActivities: vi.fn(),
}));
const createGoalStore = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/server/access/commands", () => ({ requireMember, getCurrentMember }));
vi.mock("@/server/adapters/supabase-goals", () => ({ createGoalStore }));

import {
  goalEffects,
  readGoalsIfSignedIn,
  readOwnGoals,
  submitGoal,
  submitGoalPause,
  submitGoalRemove,
} from "./commands";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const ID = "44444444-4444-4444-8444-444444444444";

function form(fields: Record<string, string | Blob>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function goalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    user_id: ME.id,
    metric: "hours",
    target: "4.00",
    paused: false,
    milestone_week: null,
    milestone_level: 0,
    created_at: "2026-12-14T10:00:00Z",
    updated_at: "2026-12-14T10:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireMember.mockResolvedValue(ME);
  getCurrentMember.mockResolvedValue(ME);
  createGoalStore.mockImplementation(() => store);
  store.listOwnActivities.mockResolvedValue([]);
  store.setMilestone.mockResolvedValue(undefined);
});

describe("goal commands", () => {
  it("SC-001 sends an unauthenticated caller to re-entry and touches nothing", async () => {
    requireMember.mockRejectedValue(new Error("REDIRECT /sign-in"));
    await expect(readOwnGoals()).rejects.toThrow("REDIRECT");
    await expect(submitGoal(form({ metric: "hours", target: "3" }))).rejects.toThrow("REDIRECT");
    await expect(submitGoalPause(ID, form({ paused: "yes" }))).rejects.toThrow("REDIRECT");
    await expect(submitGoalRemove(ID)).rejects.toThrow("REDIRECT");
    expect(createGoalStore).not.toHaveBeenCalled();
  });

  it("wires the Next cookie store into the adapter", async () => {
    store.list.mockResolvedValue([]);
    await readOwnGoals();
    const cookies = createGoalStore.mock.calls[0]?.[0];
    expect(cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    cookies.set("n", "v", { httpOnly: true });
    expect(cookieStore.set).toHaveBeenCalledWith("n", "v", { httpOnly: true });
  });

  it("reads return view models without owner ids or milestone bookkeeping", async () => {
    store.list.mockResolvedValue([goalRow()]);
    const view = await readOwnGoals();
    expect(view.goals).toHaveLength(1);
    expect(view.goals[0]).toMatchObject({ id: ID, metric: "hours", target: 4 });
    expect(view.goals[0]).not.toHaveProperty("user_id");
    expect(view.goals[0]).not.toHaveProperty("milestone_week");
  });

  it("SC-001 the home read returns null without a session and reads nothing", async () => {
    getCurrentMember.mockResolvedValue(null);
    expect(await readGoalsIfSignedIn()).toBeNull();
    expect(createGoalStore).not.toHaveBeenCalled();
    getCurrentMember.mockResolvedValue(ME);
    store.list.mockResolvedValue([goalRow()]);
    expect((await readGoalsIfSignedIn())?.goals).toHaveLength(1);
    expect(store.list).toHaveBeenCalledWith(ME.id);
  });

  it("lets a persistence failure on a read reach the error screen", async () => {
    store.list.mockRejectedValue(new Error("db down"));
    await expect(readOwnGoals()).rejects.toThrow("db down");
  });

  it("saves for the verified member and ignores forged fields in the form", async () => {
    store.upsert.mockResolvedValue(goalRow());
    const result = await submitGoal(
      form({ metric: "hours", target: "4", userId: "someone-else", user_id: "x", paused: "true" }),
    );
    expect(result).toMatchObject({ status: "saved", goal: { id: ID, metric: "hours" } });
    expect(store.upsert).toHaveBeenCalledWith(ME.id, { metric: "hours", target: 4 });
  });

  it("hands the typed text back with the errors so a rejected goal keeps the form filled in", async () => {
    const result = await submitGoal(
      form({ metric: "time", target: "4", unrelated: "dropped", userId: "x" }),
    );
    expect(result).toEqual({
      status: "invalid",
      errors: { metric: "invalid" },
      values: { metric: "time", target: "4" },
    });
    expect(store.upsert).not.toHaveBeenCalled();
  });

  it("drops non-text form entries from the values it hands back", async () => {
    const result = await submitGoal(form({ metric: new Blob(["x"]), target: "0" }));
    expect(result).toMatchObject({ status: "invalid" });
    expect(result.status === "invalid" && result.values).not.toHaveProperty("metric");
  });

  it("reports unavailable, with the typed values, when persistence fails", async () => {
    store.upsert.mockRejectedValue(new Error("db down"));
    const fields = { metric: "hours", target: "4" };
    expect(await submitGoal(form(fields))).toEqual({ status: "unavailable", values: fields });
    createGoalStore.mockImplementation(() => {
      throw new Error("misconfigured");
    });
    expect(await submitGoal(form(fields))).toMatchObject({ status: "unavailable" });
    expect(await submitGoalPause(ID, form({ paused: "yes" }))).toEqual({ status: "unavailable" });
    expect(await submitGoalRemove(ID)).toEqual({ status: "unavailable" });
  });

  it("pauses and removes through the owner-scoped store, and reports not found for others", async () => {
    store.setPaused.mockResolvedValue(goalRow({ paused: true }));
    expect(await submitGoalPause(ID, form({ paused: "yes" }))).toEqual({ status: "done" });
    expect(store.setPaused).toHaveBeenCalledWith(ME.id, ID, true);

    store.remove.mockResolvedValue(true);
    expect(await submitGoalRemove(ID)).toEqual({ status: "done" });
    expect(store.remove).toHaveBeenCalledWith(ME.id, ID);

    store.setPaused.mockResolvedValue(null);
    store.remove.mockResolvedValue(false);
    expect(await submitGoalPause(ID, form({ paused: "yes" }))).toEqual({ status: "not_found" });
    expect(await submitGoalRemove(ID)).toEqual({ status: "not_found" });
  });

  it("builds the goal-reaction step on the member's own session store", async () => {
    store.list.mockResolvedValue([]);
    const effects = await goalEffects();
    expect(await effects.afterChange(ME.id, { kind: "created", activityId: "x" })).toEqual({
      newBadges: [],
      goalReactions: [],
    });
    expect(store.list).toHaveBeenCalledWith(ME.id);
  });
});
