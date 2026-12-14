import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("./supabase-admin", () => ({ createAdminClient }));

import type { CookieStore } from "./supabase-access";
import { createMotivationStore } from "./supabase-motivation";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};

type Result = { data?: unknown; error?: unknown };
type Call = [string, ...unknown[]];

/** Chainable query double: each `from(table)` consumes the next queued result for that table. */
function clientWith(results: Record<string, Result[]>) {
  const log: { table: string; calls: Call[] }[] = [];
  const queues = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, [...v]]));
  const from = vi.fn((table: string) => {
    const entry = { table, calls: [] as Call[] };
    log.push(entry);
    const result = queues[table]?.shift() ?? {};
    const chain: Record<string, unknown> = {};
    for (const name of [
      "select",
      "insert",
      "delete",
      "eq",
      "in",
      "is",
      "not",
      "order",
      "limit",
      "maybeSingle",
    ]) {
      chain[name] = (...args: unknown[]) => {
        entry.calls.push([name, ...args]);
        return name === "maybeSingle"
          ? Promise.resolve({ data: result.data ?? null, error: result.error ?? null })
          : chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: result.data ?? null, error: result.error ?? null }).then(resolve);
    return chain;
  });
  return { from, log };
}

const cookies: CookieStore = { getAll: () => [], set: () => {} };
const ITEM = "00000000-0000-4000-8000-000000000001";
const ITEM2 = "00000000-0000-4000-8000-000000000002";
const row = (id: string) => ({
  id,
  kind: "pep_talk",
  body: "x",
  attribution: null,
  video_url: null,
  mood_tags: [],
});

function store(member: Record<string, Result[]> = {}, admin: Record<string, Result[]> = {}) {
  const m = clientWith(member);
  const a = clientWith(admin);
  createServerClient.mockImplementation(() => ({ from: m.from }));
  createAdminClient.mockImplementation(() => ({ from: a.from }));
  return { store: createMotivationStore(cookies, env), member: m, admin: a };
}

beforeEach(() => {
  createServerClient.mockReset();
  createAdminClient.mockReset();
});

describe("reads under the member's own session", () => {
  it("reads only approved items with an explicit column list", async () => {
    const { store: s, member } = store({ motivation_items: [{ data: [row(ITEM)] }] });
    expect(await s.listApproved()).toEqual([row(ITEM)]);
    const { calls } = member.log[0]!;
    expect(calls).toContainEqual(["eq", "status", "approved"]);
    const columns = calls.find(([name]) => name === "select")![1] as string;
    expect(columns).not.toMatch(/status|suggested_by|reviewed_by|\*/);
  });

  it("reads one approved item or null, and fails generically", async () => {
    const found = store({ motivation_items: [{ data: row(ITEM) }] });
    expect(await found.store.getApproved(ITEM)).toEqual(row(ITEM));
    expect(found.member.log[0]!.calls).toContainEqual(["eq", "status", "approved"]);
    expect(await store({}).store.getApproved(ITEM)).toBeNull();
    await expect(
      store({ motivation_items: [{ error: { message: "secret" } }] }).store.getApproved(ITEM),
    ).rejects.toThrow("could not read motivation item");
    await expect(
      store({ motivation_items: [{ error: { message: "secret" } }] }).store.listApproved(),
    ).rejects.toThrow("could not read motivation items");
  });

  it("lists favorite ids for the one member", async () => {
    const s = store({ favorites: [{ data: [{ motivation_item_id: ITEM }] }] });
    expect(await s.store.listFavoriteIds("u1")).toEqual([ITEM]);
    expect(s.member.log[0]!.calls).toContainEqual(["eq", "user_id", "u1"]);
    await expect(store({ favorites: [{ error: {} }] }).store.listFavoriteIds("u1")).rejects.toThrow(
      "could not read favorites",
    );
  });

  it("lists favorites newest first, approved items only", async () => {
    const s = store({
      favorites: [{ data: [{ motivation_item_id: ITEM2 }, { motivation_item_id: ITEM }] }],
      motivation_items: [{ data: [row(ITEM), row(ITEM2)] }],
    });
    expect((await s.store.listFavorites("u1")).map((r) => r.id)).toEqual([ITEM2, ITEM]);
    expect(s.member.log[1]!.calls).toContainEqual(["eq", "status", "approved"]);
  });

  it("returns no favorites without a second read, and surfaces read failures", async () => {
    const empty = store({ favorites: [{ data: [] }] });
    expect(await empty.store.listFavorites("u1")).toEqual([]);
    expect(empty.member.log).toHaveLength(1);
    await expect(store({ favorites: [{ error: {} }] }).store.listFavorites("u1")).rejects.toThrow(
      "could not read favorites",
    );
    await expect(
      store({
        favorites: [{ data: [{ motivation_item_id: ITEM }] }],
        motivation_items: [{ error: {} }],
      }).store.listFavorites("u1"),
    ).rejects.toThrow("could not read motivation items");
  });

  it("drops a favorite whose item is no longer approved", async () => {
    const s = store({
      favorites: [{ data: [{ motivation_item_id: ITEM }] }],
      motivation_items: [{ data: null }],
    });
    expect(await s.store.listFavorites("u1")).toEqual([]);
  });

  it("reads the active Astro lines for the motivation moment", async () => {
    const s = store({ astro_lines: [{ data: [{ body: "Hi" }] }] });
    expect(await s.store.listAstroLines()).toEqual(["Hi"]);
    expect(s.member.log[0]!.calls).toContainEqual(["eq", "situation", "motivation"]);
    expect(s.member.log[0]!.calls).toContainEqual(["eq", "active", true]);
    await expect(store({ astro_lines: [{ error: {} }] }).store.listAstroLines()).rejects.toThrow(
      "could not read astro lines",
    );
  });
});

describe("the member's own writes", () => {
  it("saves a favorite, treats a duplicate as not new, and fails otherwise", async () => {
    const ok = store({ favorites: [{}] });
    expect(await ok.store.addFavorite("u1", ITEM)).toEqual({ created: true });
    expect(ok.member.log[0]!.calls).toContainEqual([
      "insert",
      { user_id: "u1", motivation_item_id: ITEM },
    ]);
    expect(
      await store({ favorites: [{ error: { code: "23505" } }] }).store.addFavorite("u1", ITEM),
    ).toEqual({ created: false });
    await expect(
      store({ favorites: [{ error: { code: "42501" } }] }).store.addFavorite("u1", ITEM),
    ).rejects.toThrow("could not save favorite");
  });

  it("removes only the caller's favorite", async () => {
    const s = store({ favorites: [{}] });
    await s.store.removeFavorite("u1", ITEM);
    expect(s.member.log[0]!.calls).toContainEqual(["eq", "user_id", "u1"]);
    expect(s.member.log[0]!.calls).toContainEqual(["eq", "motivation_item_id", ITEM]);
    await expect(
      store({ favorites: [{ error: {} }] }).store.removeFavorite("u1", ITEM),
    ).rejects.toThrow("could not remove favorite");
  });

  it("inserts a suggestion as pending, attributed to the member", async () => {
    const s = store({ motivation_items: [{}] });
    await s.store.createSuggestion("u1", {
      kind: "quote",
      body: "Go on.",
      attribution: "Ada",
      videoUrl: null,
    });
    expect(s.member.log[0]!.calls).toContainEqual([
      "insert",
      {
        kind: "quote",
        body: "Go on.",
        attribution: "Ada",
        video_url: null,
        status: "pending",
        suggested_by: "u1",
      },
    ]);
    await expect(
      store({ motivation_items: [{ error: {} }] }).store.createSuggestion("u1", {
        kind: "quote",
        body: "x",
        attribution: "a",
        videoUrl: null,
      }),
    ).rejects.toThrow("could not save suggestion");
  });
});

describe("flags use the service role and never leak the reporter", () => {
  it("reads open flags as bare item ids", async () => {
    const s = store({}, { content_flags: [{ data: [{ motivation_item_id: ITEM }] }] });
    expect(await s.store.listFlaggedItemIds()).toEqual([ITEM]);
    expect(s.admin.log[0]!.calls).toContainEqual(["select", "motivation_item_id"]);
    expect(s.admin.log[0]!.calls).toContainEqual(["is", "resolved_at", null]);
    await expect(
      store({}, { content_flags: [{ error: {} }] }).store.listFlaggedItemIds(),
    ).rejects.toThrow("could not read flags");
  });

  it("raises one flag when none is open", async () => {
    const s = store({}, { content_flags: [{ data: [] }, {}] });
    await s.store.flagItem(ITEM, "system_detected", null);
    expect(s.admin.log[1]!.calls).toContainEqual([
      "insert",
      { motivation_item_id: ITEM, source: "system_detected", reported_by: null },
    ]);
  });

  it("raises nothing when a flag is already open", async () => {
    const s = store({}, { content_flags: [{ data: [{ id: "f1" }] }] });
    await s.store.flagItem(ITEM, "member_report", "u1");
    expect(s.admin.log).toHaveLength(1);
  });

  it("fails generically when flags cannot be read or written", async () => {
    await expect(
      store({}, { content_flags: [{ error: {} }] }).store.flagItem(ITEM, "member_report", "u1"),
    ).rejects.toThrow("could not read flags");
    await expect(
      store({}, { content_flags: [{ data: [] }, { error: {} }] }).store.flagItem(
        ITEM,
        "member_report",
        "u1",
      ),
    ).rejects.toThrow("could not save flag");
  });
});
