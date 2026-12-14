import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("./supabase-admin", () => ({ createAdminClient }));

import type { CookieStore } from "./supabase-access";
import { createResourceStores } from "./supabase-resources";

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
      "update",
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
const RES = "00000000-0000-4000-8000-000000000001";
const RES2 = "00000000-0000-4000-8000-000000000002";
const ORG = "22222222-2222-4222-8222-222222222222";
const row = (id: string) => ({
  id,
  category: "gear",
  title: "Boots",
  description: "About boots",
  url: "https://example.com/boots",
});
const ENTRY = {
  category: "gear" as const,
  title: "Boots",
  description: "About boots",
  url: "https://example.com/boots",
};

function make(member: Record<string, Result[]> = {}, admin: Record<string, Result[]> = {}) {
  const m = clientWith(member);
  const a = clientWith(admin);
  createServerClient.mockImplementation(() => ({ from: m.from }));
  createAdminClient.mockImplementation(() => ({ from: a.from }));
  return { ...createResourceStores(cookies, env), memberLog: m.log, adminLog: a.log };
}
beforeEach(() => {
  createServerClient.mockReset();
  createAdminClient.mockReset();
});

describe("role check", () => {
  it("is true only when the member has an organizers row", async () => {
    expect(await make({ organizers: [{ data: { user_id: ORG } }] }).store.isOrganizer(ORG)).toBe(
      true,
    );
    expect(await make({}).store.isOrganizer(ORG)).toBe(false);
    await expect(make({ organizers: [{ error: {} }] }).store.isOrganizer(ORG)).rejects.toThrow(
      "could not check the role",
    );
  });
});

describe("member reads under the member's own session", () => {
  it("reads only approved resources with an explicit column list", async () => {
    const s = make({ resources: [{ data: [row(RES)] }] });
    expect(await s.store.listApproved()).toEqual([row(RES)]);
    const { calls } = s.memberLog[0]!;
    expect(calls).toContainEqual(["eq", "status", "approved"]);
    const columns = calls.find(([name]) => name === "select")![1] as string;
    expect(columns).not.toMatch(/status|suggested_by|reviewed_by|suggestion_note|\*/);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("returns an empty list for no rows and fails generically", async () => {
    expect(await make({ resources: [{ data: null }] }).store.listApproved()).toEqual([]);
    await expect(
      make({ resources: [{ error: { message: "secret" } }] }).store.listApproved(),
    ).rejects.toThrow("could not read resources");
  });

  it("reads one approved resource or null, and fails generically", async () => {
    const found = make({ resources: [{ data: row(RES) }] });
    expect(await found.store.getApproved(RES)).toEqual(row(RES));
    expect(found.memberLog[0]!.calls).toContainEqual(["eq", "status", "approved"]);
    expect(found.memberLog[0]!.calls).toContainEqual(["eq", "id", RES]);
    expect(await make({}).store.getApproved(RES)).toBeNull();
    await expect(
      make({ resources: [{ error: { message: "secret" } }] }).store.getApproved(RES),
    ).rejects.toThrow("could not read resource");
  });
});

describe("suggestions", () => {
  it("SC-016 inserts a pending row attributed to the member and never an approved one", async () => {
    const s = make({ resources: [{}] });
    await s.store.createSuggestion("u1", {
      category: "gear",
      title: "Boots",
      url: "https://example.com/boots",
      note: "Nice",
    });
    expect(s.memberLog[0]!.table).toBe("resources");
    expect(s.memberLog[0]!.calls).toContainEqual([
      "insert",
      {
        category: "gear",
        title: "Boots",
        description: "",
        url: "https://example.com/boots",
        suggestion_note: "Nice",
        status: "pending",
        suggested_by: "u1",
      },
    ]);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("fails generically", async () => {
    await expect(
      make({ resources: [{ error: { message: "secret" } }] }).store.createSuggestion("u1", {
        category: "gear",
        title: "Boots",
        url: "https://example.com/boots",
        note: null,
      }),
    ).rejects.toThrow("could not save suggestion");
  });
});

describe("flags use the service role because members cannot read the flag table", () => {
  it("opens one flag for the resource with the verified reporter", async () => {
    const s = make({}, { content_flags: [{ data: [] }, {}] });
    await s.store.flagResource(RES, "member_report", "u1");
    expect(s.memberLog).toHaveLength(0);
    expect(s.adminLog[0]!.calls).toContainEqual(["eq", "resource_id", RES]);
    expect(s.adminLog[0]!.calls).toContainEqual(["is", "resolved_at", null]);
    expect(s.adminLog[1]!.calls).toContainEqual([
      "insert",
      { resource_id: RES, source: "member_report", reported_by: "u1" },
    ]);
  });

  it("does nothing when a flag is already open", async () => {
    const s = make({}, { content_flags: [{ data: [{ id: "f1" }] }] });
    await s.store.flagResource(RES, "member_report", "u1");
    expect(s.adminLog).toHaveLength(1);
  });

  it("fails generically on either step", async () => {
    await expect(
      make({}, { content_flags: [{ error: {} }] }).store.flagResource(RES, "member_report", "u1"),
    ).rejects.toThrow("could not read flags");
    await expect(
      make({}, { content_flags: [{ data: [] }, { error: {} }] }).store.flagResource(
        RES,
        "member_report",
        "u1",
      ),
    ).rejects.toThrow("could not save flag");
  });
});

describe("Organizer reads", () => {
  it("lists pending and approved resources with the review state, oldest first", async () => {
    const s = make({
      resources: [{ data: [{ ...row(RES), status: "pending", suggestion_note: "n" }] }],
    });
    expect(await s.admin.listAll()).toHaveLength(1);
    const { calls } = s.memberLog[0]!;
    expect(calls).toContainEqual(["in", "status", ["pending", "approved"]]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: true }]);
    expect(await make({ resources: [{ data: null }] }).admin.listAll()).toEqual([]);
    await expect(make({ resources: [{ error: {} }] }).admin.listAll()).rejects.toThrow(
      "could not read resources",
    );
  });

  it("lists the ids of open resource flags under the Organizer's own session", async () => {
    const s = make({ content_flags: [{ data: [{ resource_id: RES }, { resource_id: RES2 }] }] });
    expect(await s.admin.listFlaggedIds()).toEqual([RES, RES2]);
    expect(s.memberLog[0]!.calls).toContainEqual(["not", "resource_id", "is", null]);
    expect(s.memberLog[0]!.calls).toContainEqual(["is", "resolved_at", null]);
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(await make({ content_flags: [{ data: null }] }).admin.listFlaggedIds()).toEqual([]);
    await expect(make({ content_flags: [{ error: {} }] }).admin.listFlaggedIds()).rejects.toThrow(
      "could not read flags",
    );
  });
});

describe("Organizer writes", () => {
  it("adds an approved resource reviewed by the Organizer", async () => {
    const s = make({ resources: [{}] });
    await s.admin.create(ENTRY, ORG);
    const inserted = s.memberLog[0]!.calls.find(([name]) => name === "insert")![1] as Record<
      string,
      unknown
    >;
    expect(inserted).toMatchObject({ ...ENTRY, status: "approved", reviewed_by: ORG });
    expect(typeof inserted.approved_at).toBe("string");
    await expect(make({ resources: [{ error: {} }] }).admin.create(ENTRY, ORG)).rejects.toThrow(
      "could not add resource",
    );
  });

  it("edits a live resource only while it is approved", async () => {
    const s = make({ resources: [{ data: [{ id: RES }] }] });
    expect(await s.admin.update(RES, ENTRY)).toBe(true);
    expect(s.memberLog[0]!.calls).toContainEqual(["update", ENTRY]);
    expect(s.memberLog[0]!.calls).toContainEqual(["eq", "id", RES]);
    expect(s.memberLog[0]!.calls).toContainEqual(["eq", "status", "approved"]);
  });

  it("approves only a pending resource, in the same write as the edit", async () => {
    const s = make({ resources: [{ data: [{ id: RES }] }] });
    expect(await s.admin.update(RES, ENTRY, ORG)).toBe(true);
    const change = s.memberLog[0]!.calls.find(([name]) => name === "update")![1] as Record<
      string,
      unknown
    >;
    expect(change).toMatchObject({ ...ENTRY, status: "approved", reviewed_by: ORG });
    expect(typeof change.approved_at).toBe("string");
    expect(s.memberLog[0]!.calls).toContainEqual(["eq", "status", "pending"]);
  });

  it("says no row changed when the policy or the filter matched nothing, and fails generically", async () => {
    expect(await make({ resources: [{ data: [] }] }).admin.update(RES, ENTRY)).toBe(false);
    expect(await make({ resources: [{ data: null }] }).admin.update(RES, ENTRY, ORG)).toBe(false);
    await expect(make({ resources: [{ error: {} }] }).admin.update(RES, ENTRY)).rejects.toThrow(
      "could not save resource",
    );
  });

  it("rejects only a pending resource", async () => {
    const s = make({ resources: [{ data: [{ id: RES }] }] });
    expect(await s.admin.reject(RES, ORG)).toBe(true);
    expect(s.memberLog[0]!.calls).toContainEqual([
      "update",
      { status: "rejected", reviewed_by: ORG },
    ]);
    expect(s.memberLog[0]!.calls).toContainEqual(["eq", "status", "pending"]);
    expect(await make({ resources: [{ data: [] }] }).admin.reject(RES, ORG)).toBe(false);
    expect(await make({ resources: [{ data: null }] }).admin.reject(RES, ORG)).toBe(false);
    await expect(make({ resources: [{ error: {} }] }).admin.reject(RES, ORG)).rejects.toThrow(
      "could not reject resource",
    );
  });

  it("removes a resource and says whether one was deleted", async () => {
    const s = make({ resources: [{ data: [{ id: RES }] }] });
    expect(await s.admin.remove(RES)).toBe(true);
    expect(s.memberLog[0]!.calls).toContainEqual(["delete"]);
    expect(s.memberLog[0]!.calls).toContainEqual(["eq", "id", RES]);
    expect(await make({ resources: [{ data: [] }] }).admin.remove(RES)).toBe(false);
    expect(await make({ resources: [{ data: null }] }).admin.remove(RES)).toBe(false);
    await expect(make({ resources: [{ error: {} }] }).admin.remove(RES)).rejects.toThrow(
      "could not remove resource",
    );
  });

  it("clears the open flags of one resource", async () => {
    const s = make({ content_flags: [{}] });
    await s.admin.resolveFlags(RES);
    const change = s.memberLog[0]!.calls.find(([name]) => name === "update")![1] as Record<
      string,
      unknown
    >;
    expect(typeof change.resolved_at).toBe("string");
    expect(s.memberLog[0]!.calls).toContainEqual(["eq", "resource_id", RES]);
    expect(s.memberLog[0]!.calls).toContainEqual(["is", "resolved_at", null]);
    await expect(make({ content_flags: [{ error: {} }] }).admin.resolveFlags(RES)).rejects.toThrow(
      "could not clear flags",
    );
  });
});
