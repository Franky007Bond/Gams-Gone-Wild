// Supabase adapter for the trek start date (REQ-016; SC-001, SC-003). Server-only. Both the read
// and the write run under the member's own cookie session. Members read the date through the
// `group_info` view, which exposes the date and never the invite code; only an Organizer can update
// `group_settings`, and the update policy refuses everyone else even if the service check is
// bypassed. No service-role client is used here.
import { createServerClient } from "@supabase/ssr";
import type { TrekStore } from "@/server/trek/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

export function createTrekStore(cookies: CookieStore, env: AccessEnv = process.env): TrekStore {
  const config = readAccessConfig(env);

  function client() {
    return createServerClient(config.url, config.anonKey, {
      cookieOptions: sessionCookieFlags(env),
      cookies: {
        getAll: () => cookies.getAll(),
        setAll: (list) => {
          for (const { name, value, options } of list) {
            cookies.set(name, value, withSessionFlags(options, env));
          }
        },
      },
    });
  }

  return {
    async isOrganizer(userId) {
      const { data, error } = await client()
        .from("organizers")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("could not check the role");
      return data !== null;
    },

    async readTrekDate() {
      const { data, error } = await client()
        .from("group_info")
        .select("trek_start_date")
        .maybeSingle();
      if (error) throw new Error("could not read the trek date");
      const value = (data as { trek_start_date: string | null } | null)?.trek_start_date;
      return value ?? null;
    },

    async writeTrekDate(date) {
      const { data, error } = await client()
        .from("group_settings")
        .update({ trek_start_date: date })
        .eq("id", true)
        .select("id");
      if (error) throw new Error("could not save the trek date");
      return (data ?? []).length > 0;
    },
  };
}
