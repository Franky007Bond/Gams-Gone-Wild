import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createSupabaseSeedStore } from "./supabase-seed-store";

function fakeClient(result: { data: unknown[] | null; error: { code?: string } | null }) {
  const calls: { table: string; rows: unknown; options: unknown }[] = [];
  const client = {
    from: (table: string) => ({
      upsert: (rows: unknown, options: unknown) => {
        calls.push({ table, rows, options });
        return { select: async () => result };
      },
    }),
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("Supabase seed store", () => {
  it("AC-02 inserts with ignoreDuplicates so existing rows are never overwritten", async () => {
    const { client, calls } = fakeClient({ data: [{}, {}], error: null });
    const inserted = await createSupabaseSeedStore(client).insertMissing("resources", "seed_key", [
      { seed_key: "a" },
      { seed_key: "b" },
      { seed_key: "c" },
    ]);
    expect(inserted).toBe(2);
    expect(calls[0]?.table).toBe("resources");
    expect(calls[0]?.options).toEqual({ onConflict: "seed_key", ignoreDuplicates: true });
  });

  it("AC-02 skips the call for an empty batch and treats null data as zero inserted", async () => {
    const { client, calls } = fakeClient({ data: null, error: null });
    const store = createSupabaseSeedStore(client);
    expect(await store.insertMissing("resources", "seed_key", [])).toBe(0);
    expect(calls).toHaveLength(0);
    expect(await store.insertMissing("resources", "seed_key", [{ seed_key: "a" }])).toBe(0);
  });

  it("AC-02 errors name the table and code but never the row content", async () => {
    const { client } = fakeClient({ data: null, error: { code: "42501" } });
    const attempt = createSupabaseSeedStore(client).insertMissing("astro_lines", "seed_key", [
      { seed_key: "secret-body" },
    ]);
    await expect(attempt).rejects.toThrow("seeding astro_lines failed (42501)");
    await expect(attempt).rejects.not.toThrow(/secret-body/);
  });

  it("AC-02 reports an unknown code when the error has none", async () => {
    const { client } = fakeClient({ data: null, error: {} });
    await expect(
      createSupabaseSeedStore(client).insertMissing("astro_lines", "seed_key", [{ seed_key: "a" }]),
    ).rejects.toThrow("(unknown)");
  });
});
