import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("./supabase-admin", () => ({ createAdminClient }));

import type { CookieStore } from "./supabase-access";
import { createBadgeAwardStore, createBadgeReadStore } from "./supabase-badges";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};

type Result = { data?: unknown; error?: unknown; count?: number | null };

/** A chainable query double. Every builder method returns the chain; awaiting it resolves. */
function query(result: Result) {
  const calls: [string, ...unknown[]][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["upsert", "select", "eq", "order", "not", "limit", "update", "in", "is"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  chain.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve({
      data: result.data ?? null,
      error: result.error ?? null,
      count: result.count ?? null,
    }).then(resolve);
  return { chain, calls };
}

/** One result per table, so a read that touches several tables can be set up in one go. */
function clientWith(results: Record<string, Result>) {
  const queries: Record<string, ReturnType<typeof query>> = {};
  const from = vi.fn((table: string) => {
    queries[table] = query(results[table] ?? {});
    return queries[table]!.chain;
  });
  return { from, queries };
}

const cookies: CookieStore = { getAll: () => [], set: () => {} };

function readStore(results: Record<string, Result>) {
  const client = clientWith(results);
  createServerClient.mockImplementation(() => ({ from: client.from }));
  return { store: createBadgeReadStore(cookies, env), ...client };
}

function awardStore(results: Record<string, Result>) {
  const client = clientWith(results);
  createAdminClient.mockImplementation(() => ({ from: client.from }));
  return { store: createBadgeAwardStore(env), ...client };
}

const activityRow = {
  id: "00000000-0000-4000-8000-000000000001",
  user_id: "u1",
  activity_date: "2026-12-14",
  activity_type: "running",
  duration_minutes: 30,
  distance_km: 5,
  elevation_gain_m: 100,
  effort: null,
  notes: null,
  imported: true,
  only_totals: false,
  created_at: "2026-12-14T10:00:00Z",
  updated_at: "2026-12-14T10:00:00Z",
};

beforeEach(() => vi.clearAllMocks());

describe("Supabase badge read store", () => {
  it("fails closed when the server is not configured", () => {
    expect(() => createBadgeReadStore({ getAll: () => [], set: () => {} }, {})).toThrow(
      /must be set/,
    );
  });

  it("reads only active catalogue rows, with named columns", async () => {
    const { store, queries } = readStore({ badge_catalogue: { data: [{ key: "k" }] } });
    await expect(store.readCatalogue()).resolves.toEqual([{ key: "k" }]);
    expect(queries.badge_catalogue!.calls).toContainEqual(["eq", "active", true]);
    expect(String(queries.badge_catalogue!.calls.find(([n]) => n === "select")?.[1])).not.toContain(
      "*",
    );
    await expect(readStore({}).store.readCatalogue()).resolves.toEqual([]);
    await expect(
      readStore({ badge_catalogue: { error: { message: "x" } } }).store.readCatalogue(),
    ).rejects.toThrow();
  });

  it("builds the member's facts from their own rows and counts", async () => {
    const { store, queries } = readStore({
      activities: { data: [activityRow] },
      cheers: { count: 4 },
      favorites: { count: 2 },
      motivation_items: { count: 1 },
      resources: { count: 3 },
    });
    const facts = await store.readMemberFacts("u1");
    expect(facts.sessions).toHaveLength(1);
    expect(facts.sessions[0]).toMatchObject({ date: "2026-12-14", imported: true });
    expect(facts).toMatchObject({ cheersGiven: 4, favoritesSaved: 2, approvedSuggestions: 4 });
    for (const table of ["activities", "cheers", "favorites"]) {
      expect(queries[table]!.calls).toContainEqual(["eq", "user_id", "u1"]);
    }
    expect(queries.motivation_items!.calls).toContainEqual(["eq", "suggested_by", "u1"]);
    expect(queries.resources!.calls).toContainEqual(["eq", "status", "approved"]);
  });

  it("treats missing rows and counts as zero, and fails closed on an error", async () => {
    const { store } = readStore({});
    await expect(store.readMemberFacts("u1")).resolves.toEqual({
      sessions: [],
      cheersGiven: 0,
      favoritesSaved: 0,
      approvedSuggestions: 0,
    });
    await expect(
      readStore({ activities: { error: { message: "x" } } }).store.readMemberFacts("u1"),
    ).rejects.toThrow();
    await expect(
      readStore({ cheers: { error: { message: "x" } } }).store.readMemberFacts("u1"),
    ).rejects.toThrow();
  });

  it("lists earned badges for the member, and the group's", async () => {
    const mine = readStore({ user_badges: { data: [{ badge_key: "a", earned_at: "t" }] } });
    await expect(mine.store.listEarned("u1")).resolves.toEqual(new Map([["a", "t"]]));
    expect(mine.queries.user_badges!.calls).toContainEqual(["eq", "user_id", "u1"]);
    await expect(readStore({}).store.listEarned("u1")).resolves.toEqual(new Map());
    await expect(
      readStore({ user_badges: { error: { message: "x" } } }).store.listEarned("u1"),
    ).rejects.toThrow();

    const group = readStore({ group_badges: { data: [{ badge_key: "g", earned_at: "t" }] } });
    await expect(group.store.listEarnedGroup()).resolves.toEqual(new Map([["g", "t"]]));
    await expect(readStore({}).store.listEarnedGroup()).resolves.toEqual(new Map());
    await expect(
      readStore({ group_badges: { error: { message: "x" } } }).store.listEarnedGroup(),
    ).rejects.toThrow();
  });

  it("lists the member's unseen badges, oldest first", async () => {
    const mine = readStore({ user_badges: { data: [{ badge_key: "a" }, { badge_key: "b" }] } });
    await expect(mine.store.listUnseen("u1")).resolves.toEqual(["a", "b"]);
    expect(mine.queries.user_badges!.calls).toContainEqual(["eq", "user_id", "u1"]);
    expect(mine.queries.user_badges!.calls).toContainEqual(["is", "seen_at", null]);
    await expect(
      readStore({ user_badges: { error: { message: "x" } } }).store.listUnseen("u1"),
    ).rejects.toThrow();
  });
});

describe("Supabase badge award store (service role, SC-004)", () => {
  it("awards insert-only and returns only the keys it created", async () => {
    const { store, queries } = awardStore({ user_badges: { data: [{ badge_key: "a" }] } });
    await expect(store.awardMember("u1", ["a", "b"])).resolves.toEqual(["a"]);
    expect(queries.user_badges!.calls).toContainEqual([
      "upsert",
      [
        { user_id: "u1", badge_key: "a" },
        { user_id: "u1", badge_key: "b" },
      ],
      { onConflict: "user_id,badge_key", ignoreDuplicates: true },
    ]);
    await expect(awardStore({}).store.awardMember("u1", ["a"])).resolves.toEqual([]);
    await expect(
      awardStore({ user_badges: { error: { message: "x" } } }).store.awardMember("u1", ["a"]),
    ).rejects.toThrow();
  });

  it("marks only the member's still-unseen badges as seen", async () => {
    const { store, queries } = awardStore({});
    await store.markSeen("u1", ["a", "b"]);
    const calls = queries.user_badges!.calls;
    expect(calls).toContainEqual(["eq", "user_id", "u1"]);
    expect(calls).toContainEqual(["in", "badge_key", ["a", "b"]]);
    expect(calls).toContainEqual(["is", "seen_at", null]);
    expect(calls.find(([name]) => name === "update")?.[1]).toEqual({
      seen_at: expect.any(String),
    });
    const untouched = awardStore({});
    await untouched.store.markSeen("u1", []);
    expect(untouched.queries.user_badges).toBeUndefined();
    await expect(
      awardStore({ user_badges: { error: { message: "x" } } }).store.markSeen("u1", ["a"]),
    ).rejects.toThrow();
  });

  it("awards group badges insert-only, linking a challenge only when given", async () => {
    const { store, queries } = awardStore({ group_badges: { data: [{ badge_key: "g" }] } });
    await expect(
      store.awardGroup([
        { key: "g", challengeId: null },
        { key: "c", challengeId: "c-1" },
      ]),
    ).resolves.toEqual(["g"]);
    expect(queries.group_badges!.calls).toContainEqual([
      "upsert",
      [
        { badge_key: "g", challenge_id: null },
        { badge_key: "c", challenge_id: "c-1" },
      ],
      { onConflict: "badge_key", ignoreDuplicates: true },
    ]);
    await expect(
      awardStore({}).store.awardGroup([{ key: "g", challengeId: null }]),
    ).resolves.toEqual([]);
    await expect(
      awardStore({ group_badges: { error: { message: "x" } } }).store.awardGroup([
        { key: "g", challengeId: null },
      ]),
    ).rejects.toThrow();
  });

  it("reads group totals and flags, never returning another member's row", async () => {
    const { store } = awardStore({
      activities: {
        data: [
          {
            user_id: "a",
            activity_date: "2026-12-14",
            duration_minutes: 60,
            elevation_gain_m: 500,
          },
          {
            user_id: "b",
            activity_date: "2026-12-15",
            duration_minutes: 30,
            elevation_gain_m: null,
          },
        ],
      },
      profiles: { data: [{ id: "a" }, { id: "b" }] },
      group_challenges: { data: [{ id: "c-1" }] },
    });
    const result = await store.readGroupFacts();
    expect(result).toEqual({
      facts: { ascentM: 500, minutes: 90, everyoneActive: true, challengeCompleted: true },
      challengeId: "c-1",
    });
  });

  it("reads empty group facts, and fails closed when any read fails", async () => {
    await expect(awardStore({}).store.readGroupFacts()).resolves.toEqual({
      facts: { ascentM: 0, minutes: 0, everyoneActive: false, challengeCompleted: false },
      challengeId: null,
    });
    for (const table of ["activities", "profiles", "group_challenges"]) {
      await expect(
        awardStore({ [table]: { error: { message: "x" } } }).store.readGroupFacts(),
      ).rejects.toThrow();
    }
  });
});
