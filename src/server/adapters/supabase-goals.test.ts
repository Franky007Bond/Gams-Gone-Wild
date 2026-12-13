import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));

import type { CookieStore } from "./supabase-access";
import { createGoalStore } from "./supabase-goals";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};
const row = { id: "g1", user_id: "u1" };

/** A chainable query double. Every builder method returns the chain; the terminal resolves. */
function query(result: { data?: unknown; error?: unknown }) {
  const calls: [string, ...unknown[]][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["upsert", "update", "delete", "select", "eq", "order", "or"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  const settle = async () => ({ data: result.data ?? null, error: result.error ?? null });
  chain.single = async () => {
    calls.push(["single"]);
    return settle();
  };
  chain.maybeSingle = async () => {
    calls.push(["maybeSingle"]);
    return settle();
  };
  chain.then = (resolve: (value: unknown) => unknown) => settle().then(resolve);
  return { chain, calls };
}

function storeWith(result: { data?: unknown; error?: unknown }) {
  const q = query(result);
  const from = vi.fn(() => q.chain);
  createServerClient.mockImplementation(() => ({ from }));
  const cookies: CookieStore & { written: unknown[][] } = {
    written: [],
    getAll: () => [{ name: "a", value: "b" }],
    set: (...args) => void cookies.written.push(args),
  };
  return { store: createGoalStore(cookies, env), calls: q.calls, from, cookies };
}

beforeEach(() => vi.clearAllMocks());

describe("Supabase goal store", () => {
  it("fails closed when the server is not configured", () => {
    expect(() => createGoalStore({ getAll: () => [], set: () => {} }, {})).toThrow(/must be set/);
  });

  it("list is scoped to the member and selects named columns, never *", async () => {
    const { store, calls, from } = storeWith({ data: [row] });
    await expect(store.list("u1")).resolves.toEqual([row]);
    expect(from).toHaveBeenCalledWith("weekly_goals");
    expect(calls).toContainEqual(["eq", "user_id", "u1"]);
    expect(String(calls.find(([n]) => n === "select")?.[1])).not.toContain("*");
    const none = storeWith({ data: null });
    await expect(none.store.list("u1")).resolves.toEqual([]);
  });

  it("upsert writes only owner, metric, and target, so an existing pause is kept", async () => {
    const { store, calls } = storeWith({ data: row });
    await expect(store.upsert("u1", { metric: "hours", target: 4 })).resolves.toEqual(row);
    expect(calls[0]).toEqual([
      "upsert",
      { user_id: "u1", metric: "hours", target: 4 },
      { onConflict: "user_id,metric" },
    ]);
  });

  it("setPaused, remove, and setMilestone filter by id and owner", async () => {
    const paused = storeWith({ data: row });
    await expect(paused.store.setPaused("u1", "g1", true)).resolves.toEqual(row);
    expect(paused.calls).toContainEqual(["update", { paused: true }]);
    expect(paused.calls).toContainEqual(["eq", "id", "g1"]);
    expect(paused.calls).toContainEqual(["eq", "user_id", "u1"]);
    const missing = storeWith({ data: null });
    await expect(missing.store.setPaused("u1", "g1", true)).resolves.toBeNull();

    const hit = storeWith({ data: [{ id: "g1" }] });
    await expect(hit.store.remove("u1", "g1")).resolves.toBe(true);
    expect(hit.calls).toContainEqual(["eq", "user_id", "u1"]);
    await expect(storeWith({ data: [] }).store.remove("u1", "g1")).resolves.toBe(false);
    await expect(storeWith({ data: null }).store.remove("u1", "g1")).resolves.toBe(false);

    const milestone = storeWith({});
    await milestone.store.setMilestone("u1", "g1", "2026-12-14", 2);
    expect(milestone.calls).toContainEqual([
      "update",
      { milestone_week: "2026-12-14", milestone_level: 2 },
    ]);
    expect(milestone.calls).toContainEqual(["eq", "user_id", "u1"]);
  });

  it("claimMilestone is one conditional update and reports whether it won", async () => {
    const won = storeWith({ data: [{ id: "g1" }] });
    await expect(won.store.claimMilestone("u1", "g1", "2026-12-14", 2)).resolves.toBe(true);
    expect(won.calls).toContainEqual([
      "or",
      "milestone_week.is.null,milestone_week.neq.2026-12-14,milestone_level.lt.2",
    ]);
    expect(won.calls).toContainEqual(["eq", "user_id", "u1"]);
    await expect(
      storeWith({ data: [] }).store.claimMilestone("u1", "g1", "2026-12-14", 2),
    ).resolves.toBe(false);
    await expect(
      storeWith({ data: null }).store.claimMilestone("u1", "g1", "2026-12-14", 2),
    ).resolves.toBe(false);
  });

  it("lists the member's own activities, newest first", async () => {
    const { store, calls, from } = storeWith({ data: [row] });
    await expect(store.listOwnActivities("u1")).resolves.toEqual([row]);
    expect(from).toHaveBeenCalledWith("activities");
    expect(calls).toContainEqual(["eq", "user_id", "u1"]);
    expect(calls).toContainEqual(["order", "activity_date", { ascending: false }]);
    await expect(storeWith({ data: null }).store.listOwnActivities("u1")).resolves.toEqual([]);
  });

  it("turns every provider error into a generic one that carries no detail", async () => {
    const { store } = storeWith({ error: { message: "secret schema detail" } });
    for (const run of [
      () => store.list("u1"),
      () => store.upsert("u1", { metric: "hours", target: 4 }),
      () => store.setPaused("u1", "g1", true),
      () => store.remove("u1", "g1"),
      () => store.setMilestone("u1", "g1", "2026-12-14", 1),
      () => store.claimMilestone("u1", "g1", "2026-12-14", 1),
      () => store.listOwnActivities("u1"),
    ]) {
      const error = await run().catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain("secret");
    }
    await expect(
      storeWith({ data: null }).store.upsert("u1", { metric: "hours", target: 4 }),
    ).rejects.toThrow();
  });

  it("applies the session cookie flags to any cookie the library refreshes (OD-003)", async () => {
    const { store, cookies } = storeWith({ data: [] });
    await store.list("u1");
    const options = createServerClient.mock.calls[0]?.[2];
    expect(options.cookieOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    options.cookies.setAll([{ name: "sb", value: "t", options: { httpOnly: false } }]);
    expect(cookies.written[0]).toEqual([
      "sb",
      "t",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax" }),
    ]);
  });
});
