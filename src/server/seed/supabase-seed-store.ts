import type { SupabaseClient } from "@supabase/supabase-js";
import type { SeedStore } from "./run-seed.ts";

/**
 * Add-only store: `ignoreDuplicates` makes the insert ON CONFLICT DO NOTHING, so existing rows
 * (including Organizer edits) are never overwritten. Must be given the service-role client.
 */
export function createSupabaseSeedStore(client: SupabaseClient): SeedStore {
  return {
    async insertMissing(table, conflictColumn, rows) {
      if (rows.length === 0) return 0;
      const { data, error } = await client
        .from(table)
        .upsert(rows, { onConflict: conflictColumn, ignoreDuplicates: true })
        .select();
      // Report only the table and error code: never row content.
      if (error) throw new Error(`seeding ${table} failed (${error.code ?? "unknown"})`);
      return data?.length ?? 0;
    },
  };
}
