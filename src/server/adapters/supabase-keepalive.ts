// Supabase adapter for the daily keep-alive (REQ-022; SC-004, SC-014). Server-only. It reads one
// row's id from the single-row settings table and writes nothing. The service-role client is used
// because no member is signed in; the selected column is not the invite code (SC-001).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KeepAliveStore } from "@/server/jobs/keep-alive";
import { createAdminClient } from "./supabase-admin";

export function createKeepAliveStore(client: SupabaseClient = createAdminClient()): KeepAliveStore {
  return {
    async ping() {
      const { error } = await client.from("group_settings").select("id").limit(1);
      if (error) throw new Error("could not reach the database");
    },
  };
}
