import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityDraft } from "@/domain/activity";

const createServerClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));

import type { CookieStore } from "./supabase-access";
import { createActivityStore } from "./supabase-activities";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};
const draft: ActivityDraft = {
  date: "2026-12-13",
  type: "running",
  durationMinutes: 45,
  distanceKm: 8.2,
  elevationGainM: null,
  effort: 6,
  notes: "ok",
  onlyTotals: true,
};
const row = { id: "a1", user_id: "u1" };

/** A chainable query double. Every builder method returns the chain; the terminal resolves. */
function query(result: { data?: unknown; error?: unknown }) {
  const calls: [string, ...unknown[]][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["insert", "update", "delete", "select", "eq", "order"]) {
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
  // Awaiting the chain itself (list and delete) resolves like the terminals.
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
  return { store: createActivityStore(cookies, env), calls: q.calls, from, cookies };
}

beforeEach(() => vi.clearAllMocks());

describe("Supabase activity store", () => {
  it("fails closed when the server is not configured", () => {
    expect(() => createActivityStore({ getAll: () => [], set: () => {} }, {})).toThrow(
      /must be set/,
    );
  });

  it("insert writes the member's id and the imported flag from the server, and selects named columns", async () => {
    const { store, calls, from } = storeWith({ data: row });
    await expect(store.insert("u1", draft, { imported: false })).resolves.toEqual(row);
    expect(from).toHaveBeenCalledWith("activities");
    expect(calls[0]).toEqual([
      "insert",
      {
        user_id: "u1",
        activity_date: "2026-12-13",
        activity_type: "running",
        duration_minutes: 45,
        distance_km: 8.2,
        elevation_gain_m: null,
        effort: 6,
        notes: "ok",
        only_totals: true,
        imported: false,
      },
    ]);
    expect(String(calls[1]?.[1])).not.toContain("*");
  });

  it("update filters by id and owner, and never writes the imported flag or owner", async () => {
    const { store, calls } = storeWith({ data: row });
    await store.update("u1", "a1", draft);
    const written = calls.find(([name]) => name === "update")?.[1] as Record<string, unknown>;
    expect(written).not.toHaveProperty("imported");
    expect(written).not.toHaveProperty("user_id");
    expect(calls).toContainEqual(["eq", "id", "a1"]);
    expect(calls).toContainEqual(["eq", "user_id", "u1"]);
  });

  it("update returns null when no row matched (not found, or not the member's)", async () => {
    const { store } = storeWith({ data: null });
    await expect(store.update("u1", "a1", draft)).resolves.toBeNull();
  });

  it("remove filters by id and owner and reports whether a row was deleted", async () => {
    const hit = storeWith({ data: [{ id: "a1" }] });
    await expect(hit.store.remove("u1", "a1")).resolves.toBe(true);
    expect(hit.calls).toContainEqual(["eq", "id", "a1"]);
    expect(hit.calls).toContainEqual(["eq", "user_id", "u1"]);
    const miss = storeWith({ data: [] });
    await expect(miss.store.remove("u1", "a1")).resolves.toBe(false);
    const none = storeWith({ data: null });
    await expect(none.store.remove("u1", "a1")).resolves.toBe(false);
  });

  it("get and list are scoped to the member, and list is newest first", async () => {
    const one = storeWith({ data: row });
    await expect(one.store.get("u1", "a1")).resolves.toEqual(row);
    expect(one.calls).toContainEqual(["eq", "user_id", "u1"]);
    const missing = storeWith({ data: null });
    await expect(missing.store.get("u1", "a1")).resolves.toBeNull();

    const many = storeWith({ data: [row] });
    await expect(many.store.listOwn("u1")).resolves.toEqual([row]);
    expect(many.calls).toContainEqual(["eq", "user_id", "u1"]);
    expect(many.calls).toContainEqual(["order", "activity_date", { ascending: false }]);
    const empty = storeWith({ data: null });
    await expect(empty.store.listOwn("u1")).resolves.toEqual([]);
  });

  it("turns every provider error into a generic one that carries no detail", async () => {
    const failure = { message: "secret schema detail" };
    const { store } = storeWith({ error: failure });
    for (const run of [
      () => store.insert("u1", draft, { imported: false }),
      () => store.update("u1", "a1", draft),
      () => store.remove("u1", "a1"),
      () => store.get("u1", "a1"),
      () => store.listOwn("u1"),
    ]) {
      const error = await run().catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain("secret");
    }
    const insertFails = storeWith({ data: null });
    await expect(insertFails.store.insert("u1", draft, { imported: false })).rejects.toThrow();
  });

  it("applies the session cookie flags to any cookie the library refreshes (OD-003)", async () => {
    const { store, cookies } = storeWith({ data: row });
    await store.get("u1", "a1");
    const options = createServerClient.mock.calls[0]?.[2];
    expect(options.cookieOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    expect(options.cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    options.cookies.setAll([
      { name: "sb", value: "t", options: { httpOnly: false, secure: false } },
    ]);
    expect(cookies.written[0]).toEqual([
      "sb",
      "t",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax" }),
    ]);
  });
});
