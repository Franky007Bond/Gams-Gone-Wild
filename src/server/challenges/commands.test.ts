import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "a", value: "b", path: "/" }]),
  set: vi.fn(),
}));
const requireMember = vi.hoisted(() => vi.fn());
const getCurrentMember = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  isOrganizer: vi.fn(),
  getActive: vi.fn(),
  listEnded: vi.fn(),
  periodTotals: vi.fn(),
  replaceActive: vi.fn(),
  end: vi.fn(),
}));
const reached = vi.hoisted(() => ({ claimReached: vi.fn() }));
const createChallengeStore = vi.hoisted(() => vi.fn());
const createChallengeReachedStore = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/server/access/commands", () => ({ requireMember, getCurrentMember }));
vi.mock("@/server/adapters/supabase-challenges", () => ({
  createChallengeStore,
  createChallengeReachedStore,
}));

import {
  challengeEffects,
  readChallengeAdmin,
  readChallengesIfSignedIn,
  submitChallenge,
  submitChallengeEnd,
} from "./commands";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const ID = "55555555-5555-4555-8555-555555555555";

function form(fields: Record<string, string | Blob>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    metric: "ascent",
    target: "1000.00",
    period_start: "2099-01-01",
    period_end: "2099-01-31",
    status: "active",
    target_reached_at: null,
    ended_at: null,
    created_at: "2026-12-14T10:00:00Z",
    ...overrides,
  };
}

const fields = {
  metric: "ascent",
  target: "1000",
  periodStart: "2099-01-01",
  periodEnd: "2099-01-31",
};

beforeEach(() => {
  vi.clearAllMocks();
  requireMember.mockResolvedValue(ME);
  getCurrentMember.mockResolvedValue(ME);
  createChallengeStore.mockImplementation(() => store);
  createChallengeReachedStore.mockImplementation(() => reached);
  store.isOrganizer.mockResolvedValue(true);
  store.getActive.mockResolvedValue(null);
  store.listEnded.mockResolvedValue([]);
  store.periodTotals.mockResolvedValue({ sessions: 0, minutes: 0, ascentM: 0, distanceKm: 0 });
});

describe("challenge commands", () => {
  it("SC-001 sends an unauthenticated caller to re-entry and touches nothing", async () => {
    requireMember.mockRejectedValue(new Error("REDIRECT /sign-in"));
    await expect(readChallengeAdmin()).rejects.toThrow("REDIRECT");
    await expect(submitChallenge(form(fields))).rejects.toThrow("REDIRECT");
    await expect(submitChallengeEnd(ID)).rejects.toThrow("REDIRECT");
    expect(createChallengeStore).not.toHaveBeenCalled();
  });

  it("wires the Next cookie store into the adapter", async () => {
    await readChallengeAdmin();
    const cookies = createChallengeStore.mock.calls[0]?.[0];
    expect(cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    cookies.set("n", "v", { httpOnly: true });
    expect(cookieStore.set).toHaveBeenCalledWith("n", "v", { httpOnly: true });
  });

  it("SC-001 the home read returns null without a session and reads nothing", async () => {
    getCurrentMember.mockResolvedValue(null);
    expect(await readChallengesIfSignedIn()).toBeNull();
    expect(createChallengeStore).not.toHaveBeenCalled();
    getCurrentMember.mockResolvedValue(ME);
    store.getActive.mockResolvedValue(row());
    expect((await readChallengesIfSignedIn())?.active).toMatchObject({ id: ID, metric: "ascent" });
  });

  it("the admin read says whether the verified member is an Organizer", async () => {
    expect((await readChallengeAdmin()).isOrganizer).toBe(true);
    expect(store.isOrganizer).toHaveBeenCalledWith(ME.id);
    store.isOrganizer.mockResolvedValue(false);
    expect((await readChallengeAdmin()).isOrganizer).toBe(false);
  });

  it("starts a challenge for an Organizer, reading only the four named fields", async () => {
    store.replaceActive.mockResolvedValue(row());
    const result = await submitChallenge(
      form({ ...fields, status: "ended", createdBy: "x", role: "organizer" }),
    );
    expect(result).toMatchObject({ status: "saved", challenge: { id: ID, target: 1000 } });
    expect(store.replaceActive).toHaveBeenCalledWith({
      metric: "ascent",
      target: 1000,
      periodStart: "2099-01-01",
      periodEnd: "2099-01-31",
    });
  });

  it("hands the typed text back with the errors, dropping non-text entries", async () => {
    const result = await submitChallenge(
      form({ ...fields, metric: "steps", periodEnd: new Blob(["x"]) }),
    );
    expect(result).toMatchObject({ status: "invalid", errors: { metric: "invalid" } });
    expect(result.status === "invalid" && result.values).toEqual({
      metric: "steps",
      target: "1000",
      periodStart: "2099-01-01",
    });
    expect(store.replaceActive).not.toHaveBeenCalled();
  });

  it("SC-001 refuses a member who is not an Organizer, keeping what they typed", async () => {
    store.isOrganizer.mockResolvedValue(false);
    expect(await submitChallenge(form(fields))).toEqual({ status: "forbidden", values: fields });
    expect(await submitChallengeEnd(ID)).toEqual({ status: "forbidden" });
    expect(store.replaceActive).not.toHaveBeenCalled();
    expect(store.end).not.toHaveBeenCalled();
  });

  it("reports unavailable, with the typed values, when persistence fails", async () => {
    store.replaceActive.mockRejectedValue(new Error("db down"));
    expect(await submitChallenge(form(fields))).toEqual({ status: "unavailable", values: fields });
    createChallengeStore.mockImplementation(() => {
      throw new Error("misconfigured");
    });
    expect(await submitChallenge(form(fields))).toMatchObject({ status: "unavailable" });
    expect(await submitChallengeEnd(ID)).toEqual({ status: "unavailable" });
  });

  it("ends the active challenge for an Organizer and reports not found otherwise", async () => {
    store.end.mockResolvedValue(row({ status: "ended" }));
    expect(await submitChallengeEnd(ID)).toEqual({ status: "done" });
    expect(store.end).toHaveBeenCalledWith(ID);
    store.end.mockResolvedValue(null);
    expect(await submitChallengeEnd(ID)).toEqual({ status: "not_found" });
  });

  it("builds the target-reached step with the server-only claim", async () => {
    store.getActive.mockResolvedValue(row());
    store.periodTotals.mockResolvedValue({ sessions: 1, minutes: 0, ascentM: 1000, distanceKm: 0 });
    reached.claimReached.mockResolvedValue(true);
    const effects = await challengeEffects();
    expect(await effects.afterChange(ME.id, { kind: "created", activityId: "x" })).toEqual({
      newBadges: [],
    });
    expect(reached.claimReached).toHaveBeenCalledWith(ID);
  });
});
