import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createKeepAliveStore } from "./supabase-keepalive";

function fakeClient(error: boolean) {
  const calls: { op: string; args: unknown[] }[] = [];
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "limit"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ op, args });
      return chain;
    };
  }
  chain.then = (resolve: (value: unknown) => unknown) =>
    resolve({ data: [], error: error ? { message: "boom" } : null });
  const tables: string[] = [];
  const client = {
    from: (name: string) => {
      tables.push(name);
      return chain;
    },
  } as unknown as SupabaseClient;
  return { client, calls, tables };
}

describe("Supabase keep-alive store (SC-014, AC-04)", () => {
  it("only selects one id, never the invite code, and calls no write", async () => {
    const { client, calls, tables } = fakeClient(false);
    await createKeepAliveStore(client).ping();
    expect(tables).toEqual(["group_settings"]);
    expect(calls).toEqual([
      { op: "select", args: ["id"] },
      { op: "limit", args: [1] },
    ]);
  });

  it("throws, without provider text, when the database cannot be reached", async () => {
    const { client } = fakeClient(true);
    await expect(createKeepAliveStore(client).ping()).rejects.toThrow(
      "could not reach the database",
    );
  });
});
