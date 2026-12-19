// Service-role Supabase client (SC-004). Server-only: it bypasses row-level security, so it is
// used only for operations the specification assigns to the server (seeding, badge awards,
// analytics counting, recap records, member removal). Never import this from src/ui or src/app
// client components.
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireEncryptedUrl } from "../security/transport.ts";

export function createAdminClient(
  env: Record<string, string | undefined> = process.env,
): SupabaseClient {
  const url = env.SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set on the server");
  }
  requireEncryptedUrl(url, "SUPABASE_URL", env);
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
