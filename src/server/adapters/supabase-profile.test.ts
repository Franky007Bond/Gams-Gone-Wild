import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));

import type { CookieStore } from "./supabase-access";
import { createProfileStore } from "./supabase-profile";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};
const row = { id: "u1" };

/** A chainable query double. Every builder method returns the chain; the terminal resolves. */
function query(result: { data?: unknown; error?: unknown }) {
  const calls: [string, ...unknown[]][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["upsert", "select", "eq"]) {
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
  return { store: createProfileStore(cookies, env), calls: q.calls, from, cookies };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("profile store", () => {
  it("reads the member's own profile by id", async () => {
    const { store, calls, from } = storeWith({ data: row });
    expect(await store.getProfile("u1")).toEqual(row);
    expect(from).toHaveBeenCalledWith("profiles");
    expect(calls).toContainEqual(["eq", "id", "u1"]);
  });

  it("returns null when there is no profile yet", async () => {
    const { store } = storeWith({ data: null });
    expect(await store.getProfile("u1")).toBeNull();
  });

  it("reads settings scoped to the member and with an explicit column list", async () => {
    const { store, calls, from } = storeWith({ data: { user_id: "u1" } });
    await store.getSettings("u1");
    expect(from).toHaveBeenCalledWith("member_settings");
    expect(calls).toContainEqual(["eq", "user_id", "u1"]);
    const select = calls.find(([name]) => name === "select");
    expect(select?.[1]).not.toBe("*");
    expect(String(select?.[1])).toContain("privacy_acknowledged_at");
  });

  it("fails closed on a read error", async () => {
    const { store } = storeWith({ error: { message: "boom" } });
    await expect(store.getProfile("u1")).rejects.toThrow("could not read profile");
    await expect(store.getSettings("u1")).rejects.toThrow("could not read settings");
  });

  it("saves the profile for the caller with an emoji avatar kind only", async () => {
    const { store, calls } = storeWith({ data: row });
    await store.saveProfile("u1", { displayName: "Ada", avatar: "🐐" });
    expect(calls[0]).toEqual([
      "upsert",
      { id: "u1", display_name: "Ada", avatar_kind: "emoji", avatar_value: "🐐" },
      { onConflict: "id" },
    ]);
  });

  it("writes only the settings that were given", async () => {
    const { store, calls } = storeWith({ data: { user_id: "u1" } });
    await store.saveSettings("u1", { quietAstro: true });
    expect(calls[0]).toEqual([
      "upsert",
      { user_id: "u1", quiet_astro: true },
      { onConflict: "user_id" },
    ]);
  });

  it("writes every setting when all are given", async () => {
    const { store, calls } = storeWith({ data: { user_id: "u1" } });
    await store.saveSettings("u1", {
      weeklyEmailOptIn: false,
      quietAstro: false,
      groupComparison: true,
      privacyAcknowledgedAt: "2026-12-14T10:00:00.000Z",
    });
    expect(calls[0][1]).toEqual({
      user_id: "u1",
      weekly_email_opt_in: false,
      quiet_astro: false,
      group_comparison: true,
      privacy_acknowledged_at: "2026-12-14T10:00:00.000Z",
    });
  });

  it("fails closed on a write error or an empty result", async () => {
    const failing = storeWith({ error: { message: "boom" } });
    await expect(
      failing.store.saveProfile("u1", { displayName: "A", avatar: "🐐" }),
    ).rejects.toThrow("could not save profile");
    await expect(failing.store.saveSettings("u1", {})).rejects.toThrow("could not save settings");
    const empty = storeWith({ data: null });
    await expect(empty.store.saveSettings("u1", {})).rejects.toThrow("could not save settings");
  });

  it("applies the session cookie flags to any cookie the library refreshes (OD-003)", async () => {
    const { store, cookies } = storeWith({ data: row });
    await store.getProfile("u1");
    const options = createServerClient.mock.calls[0]?.[2];
    expect(options.cookieOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    expect(options.cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    options.cookies.setAll([{ name: "sb", value: "t", options: { httpOnly: false } }]);
    expect(cookies.written[0]).toEqual([
      "sb",
      "t",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax" }),
    ]);
  });
});
