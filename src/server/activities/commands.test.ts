import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "a", value: "b", path: "/" }]),
  set: vi.fn(),
}));
const requireMember = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  get: vi.fn(),
  listOwn: vi.fn(),
}));
const createActivityStore = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/server/access/commands", () => ({ requireMember }));
vi.mock("@/server/adapters/supabase-activities", () => ({ createActivityStore }));
const goalEffects = vi.hoisted(() => vi.fn());
vi.mock("@/server/goals/commands", () => ({ goalEffects }));
const badgeEffects = vi.hoisted(() => vi.fn());
vi.mock("@/server/badges/commands", () => ({ badgeEffects }));
const challengeEffects = vi.hoisted(() => vi.fn());
vi.mock("@/server/challenges/commands", () => ({ challengeEffects }));

import {
  readOwnActivities,
  readOwnActivity,
  submitActivityDelete,
  submitActivityEdit,
  submitNewActivity,
} from "./commands";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const ID = "33333333-3333-4333-8333-333333333333";

function form(fields: Record<string, string | Blob>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const goodFields = { date: "2026-12-13", type: "running", durationMinutes: "30" };

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    user_id: ME.id,
    activity_date: "2026-12-13",
    activity_type: "running",
    duration_minutes: 30,
    distance_km: null,
    elevation_gain_m: null,
    effort: null,
    notes: null,
    imported: false,
    only_totals: false,
    created_at: "2026-12-13T10:00:00Z",
    updated_at: "2026-12-13T10:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireMember.mockResolvedValue(ME);
  createActivityStore.mockImplementation(() => store);
  goalEffects.mockResolvedValue({
    afterChange: async () => ({ newBadges: [], goalReactions: [] }),
  });
  badgeEffects.mockResolvedValue({ afterChange: async () => ({ newBadges: [] }) });
  challengeEffects.mockResolvedValue({ afterChange: async () => ({ newBadges: [] }) });
});

describe("activity commands", () => {
  it("SC-001 sends an unauthenticated caller to re-entry and touches nothing", async () => {
    requireMember.mockRejectedValue(new Error("REDIRECT /sign-in"));
    await expect(submitNewActivity(form(goodFields))).rejects.toThrow("REDIRECT /sign-in");
    await expect(submitActivityEdit(ID, form(goodFields))).rejects.toThrow("REDIRECT");
    await expect(submitActivityDelete(ID, form({ confirmed: "yes" }))).rejects.toThrow("REDIRECT");
    await expect(readOwnActivity(ID)).rejects.toThrow("REDIRECT");
    await expect(readOwnActivities()).rejects.toThrow("REDIRECT");
    expect(createActivityStore).not.toHaveBeenCalled();
  });

  it("AC-01 saves for the verified member and ignores forged fields in the form", async () => {
    store.insert.mockResolvedValue(row());
    const result = await submitNewActivity(
      form({ ...goodFields, userId: "someone-else", user_id: "someone-else", imported: "true" }),
    );
    expect(result).toMatchObject({ status: "saved", newBadges: [], goalReactions: [] });
    const [userId, draft, options] = store.insert.mock.calls[0] ?? [];
    expect(userId).toBe(ME.id);
    expect(draft).not.toHaveProperty("userId");
    expect(options).toEqual({ imported: false });
  });

  it("wires the Next cookie store into the adapter", async () => {
    store.insert.mockResolvedValue(row());
    await submitNewActivity(form(goodFields));
    const cookies = createActivityStore.mock.calls[0]?.[0];
    expect(cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    cookies.set("n", "v", { httpOnly: true });
    expect(cookieStore.set).toHaveBeenCalledWith("n", "v", { httpOnly: true });
  });

  it("hands the typed text back with the errors so a failed save keeps the form filled in", async () => {
    const result = await submitNewActivity(
      form({ ...goodFields, durationMinutes: "0", notes: "keep me", unrelated: "dropped" }),
    );
    expect(result).toEqual({
      status: "invalid",
      errors: { durationMinutes: "out_of_range" },
      values: {
        date: "2026-12-13",
        type: "running",
        durationMinutes: "0",
        notes: "keep me",
      },
    });
    expect(store.insert).not.toHaveBeenCalled();
  });

  it("drops non-text form entries from the values it hands back", async () => {
    const result = await submitNewActivity(
      form({ ...goodFields, notes: new Blob(["x"]), durationMinutes: "0" }),
    );
    expect(result).toMatchObject({ status: "invalid", values: { type: "running" } });
    expect(result.status === "invalid" && result.errors.notes).toBe("invalid");
    expect(result.status === "invalid" && result.values).not.toHaveProperty("notes");
  });

  it("reports unavailable, with the typed values, when persistence fails", async () => {
    store.insert.mockRejectedValue(new Error("db down"));
    expect(await submitNewActivity(form(goodFields))).toEqual({
      status: "unavailable",
      values: goodFields,
    });
    createActivityStore.mockImplementation(() => {
      throw new Error("misconfigured");
    });
    expect(await submitNewActivity(form(goodFields))).toMatchObject({ status: "unavailable" });
    expect(await submitActivityEdit(ID, form(goodFields))).toMatchObject({
      status: "unavailable",
    });
    expect(await submitActivityDelete(ID, form({ confirmed: "yes" }))).toEqual({
      status: "unavailable",
    });
  });

  it("AC-03 edits through the owner-scoped store and returns the updated view", async () => {
    store.update.mockResolvedValue(row({ duration_minutes: 50 }));
    const result = await submitActivityEdit(ID, form({ ...goodFields, durationMinutes: "50" }));
    expect(result).toMatchObject({ status: "saved", activity: { durationMinutes: 50 } });
    expect(store.update.mock.calls[0]?.slice(0, 2)).toEqual([ME.id, ID]);
  });

  it("AC-04 reports not found for an activity the member does not own", async () => {
    store.update.mockResolvedValue(null);
    expect(await submitActivityEdit(ID, form(goodFields))).toEqual({ status: "not_found" });
    store.remove.mockResolvedValue(false);
    expect(await submitActivityDelete(ID, form({ confirmed: "yes" }))).toEqual({
      status: "not_found",
    });
  });

  it("AC-05 only a confirmed=yes form deletes", async () => {
    store.remove.mockResolvedValue(true);
    const unconfirmed: Record<string, string>[] = [
      {},
      { confirmed: "no" },
      { confirmed: "true" },
      { confirmed: "" },
    ];
    for (const fields of unconfirmed) {
      expect(await submitActivityDelete(ID, form(fields))).toEqual({
        status: "confirmation_required",
      });
    }
    expect(store.remove).not.toHaveBeenCalled();
    expect(await submitActivityDelete(ID, form({ confirmed: "yes" }))).toEqual({
      status: "deleted",
    });
    expect(store.remove).toHaveBeenCalledWith(ME.id, ID);
  });

  it("reads return view models without owner ids, or null when not found", async () => {
    store.get.mockResolvedValue(row());
    const view = await readOwnActivity(ID);
    expect(view).toMatchObject({ id: ID, type: "running", effortEstimated: true });
    expect(view).not.toHaveProperty("user_id");
    store.get.mockResolvedValue(null);
    expect(await readOwnActivity(ID)).toBeNull();

    store.listOwn.mockResolvedValue([row()]);
    expect(await readOwnActivities()).toHaveLength(1);
    expect(store.listOwn).toHaveBeenCalledWith(ME.id);
  });

  it("lets a persistence failure on a read reach the error screen instead of showing not found", async () => {
    store.get.mockRejectedValue(new Error("db down"));
    await expect(readOwnActivity(ID)).rejects.toThrow("db down");
  });
});
