import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("./supabase-admin", () => ({ createAdminClient }));

import { DeniedError } from "@/server/challenges/service";
import type { CookieStore } from "./supabase-access";
import { createChallengeReachedStore, createChallengeStore } from "./supabase-challenges";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};
const row = { id: "c1", metric: "ascent" };

type Result = { data?: unknown; error?: unknown };

function query(result: Result) {
  const calls: [string, ...unknown[]][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["update", "select", "eq", "is", "order", "limit"]) {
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

const cookies: CookieStore = { getAll: () => [], set: () => {} };

function storeWith(result: Result, rpcResult: Result = {}) {
  const q = query(result);
  const from = vi.fn(() => q.chain);
  const rpc = vi.fn(async () => ({ data: rpcResult.data ?? null, error: rpcResult.error ?? null }));
  createServerClient.mockImplementation(() => ({ from, rpc }));
  return { store: createChallengeStore(cookies, env), calls: q.calls, from, rpc };
}

beforeEach(() => vi.clearAllMocks());

describe("Supabase challenge store", () => {
  it("fails closed when the server is not configured", () => {
    expect(() => createChallengeStore({ getAll: () => [], set: () => {} }, {})).toThrow(
      /must be set/,
    );
  });

  it("checks the role against the organizers table for the verified member", async () => {
    const yes = storeWith({ data: { user_id: "u1" } });
    await expect(yes.store.isOrganizer("u1")).resolves.toBe(true);
    expect(yes.from).toHaveBeenCalledWith("organizers");
    expect(yes.calls).toContainEqual(["eq", "user_id", "u1"]);
    await expect(storeWith({ data: null }).store.isOrganizer("u1")).resolves.toBe(false);
    await expect(storeWith({ error: { message: "x" } }).store.isOrganizer("u1")).rejects.toThrow();
  });

  it("reads the active challenge and the ended ones, with named columns", async () => {
    const active = storeWith({ data: row });
    await expect(active.store.getActive()).resolves.toEqual(row);
    expect(active.calls).toContainEqual(["eq", "status", "active"]);
    expect(String(active.calls.find(([n]) => n === "select")?.[1])).not.toContain("*");
    await expect(storeWith({ data: null }).store.getActive()).resolves.toBeNull();
    await expect(storeWith({ error: { message: "x" } }).store.getActive()).rejects.toThrow();

    const ended = storeWith({ data: [row] });
    await expect(ended.store.listEnded(5)).resolves.toEqual([row]);
    expect(ended.calls).toContainEqual(["limit", 5]);
    await expect(storeWith({ data: null }).store.listEnded(5)).resolves.toEqual([]);
    await expect(storeWith({ error: { message: "x" } }).store.listEnded(5)).rejects.toThrow();
  });

  it("reads period totals through the aggregate function and converts them to numbers", async () => {
    const { store, rpc } = storeWith(
      {},
      { data: [{ sessions: "3", minutes: 120, ascent_m: "800", distance_km: "12.5" }] },
    );
    await expect(store.periodTotals("c1")).resolves.toEqual({
      sessions: 3,
      minutes: 120,
      ascentM: 800,
      distanceKm: 12.5,
    });
    expect(rpc).toHaveBeenCalledWith("group_challenge_progress", { p_challenge_id: "c1" });
    const empty = storeWith({}, { data: null });
    await expect(empty.store.periodTotals("c1")).resolves.toEqual({
      sessions: 0,
      minutes: 0,
      ascentM: 0,
      distanceKm: 0,
    });
    const single = storeWith(
      {},
      { data: { sessions: 1, minutes: 2, ascent_m: 3, distance_km: 4 } },
    );
    await expect(single.store.periodTotals("c1")).resolves.toMatchObject({ sessions: 1 });
    await expect(
      storeWith({}, { error: { message: "x" } }).store.periodTotals("c1"),
    ).rejects.toThrow();
  });

  it("starts a challenge through one database function and reads it back", async () => {
    const draft = {
      metric: "ascent",
      target: 1000,
      periodStart: "2026-12-14",
      periodEnd: "2026-12-31",
    } as const;
    const { store, rpc, calls } = storeWith({ data: row }, { data: "c1" });
    await expect(store.replaceActive(draft)).resolves.toEqual(row);
    expect(rpc).toHaveBeenCalledWith("start_group_challenge", {
      p_metric: "ascent",
      p_target: 1000,
      p_period_start: "2026-12-14",
      p_period_end: "2026-12-31",
    });
    expect(calls).toContainEqual(["eq", "id", "c1"]);
  });

  it("maps a database permission refusal to a denial and other failures to errors", async () => {
    const draft = {
      metric: "ascent",
      target: 1000,
      periodStart: "2026-12-14",
      periodEnd: "2026-12-31",
    } as const;
    await expect(
      storeWith({}, { error: { code: "42501" } }).store.replaceActive(draft),
    ).rejects.toBeInstanceOf(DeniedError);
    await expect(
      storeWith({}, { error: { code: "23505" } }).store.replaceActive(draft),
    ).rejects.not.toBeInstanceOf(DeniedError);
    await expect(
      storeWith({ error: { message: "x" } }, { data: "c1" }).store.replaceActive(draft),
    ).rejects.toThrow();
    await expect(
      storeWith({ data: null }, { data: "c1" }).store.replaceActive(draft),
    ).rejects.toThrow();
  });

  it("ends only an active challenge, and maps refusals the same way", async () => {
    const ok = storeWith({ data: row });
    await expect(ok.store.end("c1")).resolves.toEqual(row);
    expect(ok.calls).toContainEqual(["eq", "status", "active"]);
    await expect(storeWith({ data: null }).store.end("c1")).resolves.toBeNull();
    await expect(storeWith({ error: { code: "42501" } }).store.end("c1")).rejects.toBeInstanceOf(
      DeniedError,
    );
    await expect(storeWith({ error: { code: "XX000" } }).store.end("c1")).rejects.toThrow(
      /could not end/,
    );
  });
});

describe("Supabase challenge reached store (service role, SC-004)", () => {
  function reached(result: Result) {
    const q = query(result);
    createAdminClient.mockImplementation(() => ({ from: () => q.chain }));
    return { store: createChallengeReachedStore(env), calls: q.calls };
  }

  it("records the reached target with one conditional update and reports whether it won", async () => {
    const won = reached({ data: [{ id: "c1" }] });
    await expect(won.store.claimReached("c1")).resolves.toBe(true);
    expect(won.calls).toContainEqual(["eq", "status", "active"]);
    expect(won.calls).toContainEqual(["is", "target_reached_at", null]);
    await expect(reached({ data: [] }).store.claimReached("c1")).resolves.toBe(false);
    await expect(reached({}).store.claimReached("c1")).resolves.toBe(false);
    await expect(reached({ error: { message: "x" } }).store.claimReached("c1")).rejects.toThrow();
  });
});
