import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createRecapStore } from "./supabase-recap";

type Call = { table: string; op: string; args: unknown[] };

function fakeClient(opts: {
  settings?: { user_id: string }[];
  users?: Record<string, string | null>;
  rows?: unknown[];
  lines?: { body: string }[];
  sent?: { user_id: string }[];
  error?: boolean;
  userError?: boolean;
}) {
  const calls: Call[] = [];
  const result = (data: unknown) => ({ data, error: opts.error ? { message: "boom" } : null });
  function table(name: string) {
    const record = (op: string, ...args: unknown[]) => calls.push({ table: name, op, args });
    const chain: Record<string, unknown> = {};
    const data = () =>
      name === "member_settings"
        ? opts.settings
        : name === "astro_lines"
          ? opts.lines
          : name === "recap_sent"
            ? opts.sent
            : opts.rows;
    for (const op of ["select", "eq", "update", "order", "upsert"]) {
      chain[op] = (...args: unknown[]) => {
        record(op, ...args);
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown) => resolve(result(data()));
    return chain;
  }
  const client = {
    from: (name: string) => table(name),
    auth: {
      admin: {
        getUserById: async (id: string) =>
          opts.userError
            ? { data: { user: null }, error: { message: "boom" } }
            : { data: { user: { email: opts.users?.[id] ?? null } }, error: null },
      },
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("Supabase recap store (SC-001, SC-004)", () => {
  it("lists opted-in members with their sign-in address and skips members without one", async () => {
    const { client, calls } = fakeClient({
      settings: [{ user_id: "a" }, { user_id: "b" }],
      users: { a: "a@example.com", b: null },
    });
    const members = await createRecapStore(client).listOptedInMembers();
    expect(members).toEqual([{ id: "a", email: "a@example.com" }]);
    expect(calls).toContainEqual({
      table: "member_settings",
      op: "eq",
      args: ["weekly_email_opt_in", true],
    });
  });

  it("handles a group where nobody opted in", async () => {
    const { client } = fakeClient({ settings: undefined });
    expect(await createRecapStore(client).listOptedInMembers()).toEqual([]);
  });

  it("fails when the list or an address cannot be read", async () => {
    await expect(
      createRecapStore(fakeClient({ error: true }).client).listOptedInMembers(),
    ).rejects.toThrow("could not list members");
    await expect(
      createRecapStore(
        fakeClient({ settings: [{ user_id: "a" }], userError: true }).client,
      ).listOptedInMembers(),
    ).rejects.toThrow("could not read a member address");
  });

  it("reads one member's activities by an explicit filter and an explicit column list", async () => {
    const { client, calls } = fakeClient({ rows: [{ id: "x" }] });
    expect(await createRecapStore(client).listOwnActivities("u1")).toEqual([{ id: "x" }]);
    expect(calls).toContainEqual({ table: "activities", op: "eq", args: ["user_id", "u1"] });
    const select = calls.find((c) => c.table === "activities" && c.op === "select");
    expect(select?.args[0]).not.toBe("*");
  });

  it("returns an empty list when a member has no activities, and fails on a read error", async () => {
    expect(await createRecapStore(fakeClient({}).client).listOwnActivities("u1")).toEqual([]);
    await expect(
      createRecapStore(fakeClient({ error: true }).client).listOwnActivities("u1"),
    ).rejects.toThrow("could not list activities");
  });

  it("reads only active lines of the home situation", async () => {
    const { client, calls } = fakeClient({ lines: [{ body: "Hi" }] });
    expect(await createRecapStore(client).listAstroLines()).toEqual(["Hi"]);
    expect(calls).toContainEqual({ table: "astro_lines", op: "eq", args: ["situation", "home"] });
    expect(calls).toContainEqual({ table: "astro_lines", op: "eq", args: ["active", true] });
    expect(await createRecapStore(fakeClient({}).client).listAstroLines()).toEqual([]);
    await expect(
      createRecapStore(fakeClient({ error: true }).client).listAstroLines(),
    ).rejects.toThrow("could not list Astro lines");
  });

  it("changes only the one member's weekly email setting", async () => {
    const { client, calls } = fakeClient({});
    await createRecapStore(client).setWeeklyEmail("u1", false);
    expect(calls).toEqual([
      { table: "member_settings", op: "update", args: [{ weekly_email_opt_in: false }] },
      { table: "member_settings", op: "eq", args: ["user_id", "u1"] },
    ]);
    await expect(
      createRecapStore(fakeClient({ error: true }).client).setWeeklyEmail("u1", false),
    ).rejects.toThrow("could not change");
  });

  it("SC-014 reads the sent record of one ISO week only", async () => {
    const { client, calls } = fakeClient({ sent: [{ user_id: "a" }, { user_id: "b" }] });
    const sent = await createRecapStore(client).listSentMemberIds({ year: 2026, week: 51 });
    expect(sent).toEqual(new Set(["a", "b"]));
    expect(calls).toContainEqual({ table: "recap_sent", op: "eq", args: ["iso_year", 2026] });
    expect(calls).toContainEqual({ table: "recap_sent", op: "eq", args: ["iso_week", 51] });
    expect(
      await createRecapStore(fakeClient({}).client).listSentMemberIds({ year: 2026, week: 51 }),
    ).toEqual(new Set());
    await expect(
      createRecapStore(fakeClient({ error: true }).client).listSentMemberIds({
        year: 2026,
        week: 51,
      }),
    ).rejects.toThrow("could not read the sent record");
  });

  it("SC-014 writes the sent record once per member and week, ignoring a duplicate", async () => {
    const { client, calls } = fakeClient({});
    await createRecapStore(client).recordSent("u1", { year: 2026, week: 51 });
    expect(calls).toEqual([
      {
        table: "recap_sent",
        op: "upsert",
        args: [
          { user_id: "u1", iso_year: 2026, iso_week: 51 },
          { onConflict: "user_id,iso_year,iso_week", ignoreDuplicates: true },
        ],
      },
    ]);
    await expect(
      createRecapStore(fakeClient({ error: true }).client).recordSent("u1", {
        year: 2026,
        week: 51,
      }),
    ).rejects.toThrow("could not write the sent record");
  });
});
