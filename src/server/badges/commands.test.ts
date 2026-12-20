import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "a", value: "b", path: "/" }]),
  set: vi.fn(),
}));
const requireMember = vi.hoisted(() => vi.fn());
const getCurrentMember = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({
  readCatalogue: vi.fn(),
  readMemberFacts: vi.fn(),
  listEarned: vi.fn(),
  listEarnedGroup: vi.fn(),
  listUnseen: vi.fn(),
}));
const awards = vi.hoisted(() => ({
  readGroupFacts: vi.fn(),
  awardMember: vi.fn(),
  awardGroup: vi.fn(),
  markSeen: vi.fn(),
}));
const createBadgeReadStore = vi.hoisted(() => vi.fn());
const createBadgeAwardStore = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/server/access/commands", () => ({ requireMember, getCurrentMember }));
vi.mock("@/server/adapters/supabase-badges", () => ({
  createBadgeReadStore,
  createBadgeAwardStore,
}));

import {
  badgeEffects,
  markOwnBadgesSeen,
  readGroupBadgesIfSignedIn,
  readOwnShelf,
  readOwnUnseenBadges,
  recheckBadges,
} from "./commands";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const CATALOGUE = [
  {
    key: "first-steps",
    family: "consistency",
    name: "First Steps",
    description: "A first session",
    criterion: "sessions_total",
    threshold: 1,
    sort_order: 1,
    active: true,
  },
];
const SESSION = {
  date: "2026-12-14",
  type: "running",
  durationMinutes: 30,
  distanceKm: null,
  elevationGainM: null,
  effortForLoad: 5,
  effortEstimated: true,
  imported: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  requireMember.mockResolvedValue(ME);
  getCurrentMember.mockResolvedValue(ME);
  createBadgeReadStore.mockImplementation(() => reads);
  createBadgeAwardStore.mockImplementation(() => awards);
  reads.readCatalogue.mockResolvedValue(CATALOGUE);
  reads.readMemberFacts.mockResolvedValue({
    sessions: [SESSION],
    cheersGiven: 0,
    favoritesSaved: 0,
    approvedSuggestions: 0,
  });
  reads.listEarned.mockResolvedValue(new Map());
  reads.listEarnedGroup.mockResolvedValue(new Map());
  awards.readGroupFacts.mockResolvedValue({
    facts: { ascentM: 0, minutes: 0, everyoneActive: false, challengeCompleted: false },
    challengeId: null,
  });
  awards.awardMember.mockImplementation(async (_id: string, keys: string[]) => keys);
  awards.awardGroup.mockResolvedValue([]);
  awards.markSeen.mockResolvedValue(undefined);
  reads.listUnseen.mockResolvedValue([]);
});

describe("badge commands", () => {
  it("SC-001 sends an unauthenticated caller to re-entry and reads nothing", async () => {
    requireMember.mockRejectedValue(new Error("REDIRECT /sign-in"));
    await expect(readOwnShelf()).rejects.toThrow("REDIRECT");
    expect(createBadgeReadStore).not.toHaveBeenCalled();
  });

  it("wires the Next cookie store into the read adapter", async () => {
    await readOwnShelf();
    const cookies = createBadgeReadStore.mock.calls[0]?.[0];
    expect(cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    cookies.set("n", "v", { httpOnly: true });
    expect(cookieStore.set).toHaveBeenCalledWith("n", "v", { httpOnly: true });
  });

  it("the shelf is a view model for the verified member only", async () => {
    const shelf = await readOwnShelf();
    expect(reads.readMemberFacts).toHaveBeenCalledWith(ME.id);
    expect(reads.listEarned).toHaveBeenCalledWith(ME.id);
    expect(shelf.earned).toEqual([]);
    expect(shelf.teasers).toMatchObject([{ key: "first-steps" }]);
    expect(JSON.stringify(shelf)).not.toContain(ME.id);
  });

  it("SC-001 the home read returns null without a session and reads nothing", async () => {
    getCurrentMember.mockResolvedValue(null);
    expect(await readGroupBadgesIfSignedIn()).toBeNull();
    expect(createBadgeReadStore).not.toHaveBeenCalled();
    getCurrentMember.mockResolvedValue(ME);
    expect(await readGroupBadgesIfSignedIn()).toEqual([]);
  });

  it("builds the badge step, which awards for the verified member id it is given", async () => {
    const effects = await badgeEffects();
    const result = await effects.afterChange(ME.id, { kind: "created", activityId: "x" });
    expect(result.newBadges).toEqual([{ key: "first-steps", name: "First Steps" }]);
    expect(awards.awardMember).toHaveBeenCalledWith(ME.id, ["first-steps"]);
  });

  it("SC-001 the unseen read returns nothing without a session and reads nothing", async () => {
    getCurrentMember.mockResolvedValue(null);
    expect(await readOwnUnseenBadges()).toBeNull();
    expect(createBadgeReadStore).not.toHaveBeenCalled();
  });

  it("returns the verified member's unseen badges, and nothing when the read fails", async () => {
    reads.listUnseen.mockResolvedValue(["first-steps"]);
    expect(await readOwnUnseenBadges()).toEqual([{ key: "first-steps", name: "First Steps" }]);
    expect(reads.listUnseen).toHaveBeenCalledWith(ME.id);
    reads.listUnseen.mockRejectedValue(new Error("db down"));
    expect(await readOwnUnseenBadges()).toBeNull();
  });

  it("SC-001 marks only the verified member's badges, and only from a list of text keys", async () => {
    await markOwnBadgesSeen(["first-steps", 42, null]);
    expect(awards.markSeen).toHaveBeenCalledWith(ME.id, ["first-steps"]);
    awards.markSeen.mockClear();
    await markOwnBadgesSeen("first-steps");
    await markOwnBadgesSeen({ keys: ["x"] });
    getCurrentMember.mockResolvedValue(null);
    await markOwnBadgesSeen(["first-steps"]);
    expect(awards.markSeen).not.toHaveBeenCalled();
  });

  it("rechecks after a cheer, favorite, or approval, and never throws", async () => {
    expect(await recheckBadges(ME.id)).toEqual([{ key: "first-steps", name: "First Steps" }]);
    reads.readCatalogue.mockRejectedValue(new Error("db down"));
    expect(await recheckBadges(ME.id)).toEqual([]);
  });
});
