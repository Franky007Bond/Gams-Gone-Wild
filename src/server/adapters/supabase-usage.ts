// Supabase adapter for the usage-analytics dashboard (REQ-019; SC-001, SC-003, SC-006).
// Server-only. It runs under the Organizer's own cookie session, so the row-level policy on the
// counter applies on top of the role check, and the totals come from `public.usage_analytics`,
// which refuses a caller who is not an Organizer. No service-role client is used here: the
// service role may only write the counter, through the event boundary.
import { createServerClient } from "@supabase/ssr";
import type { UsageRow } from "@/domain/usage";
import type { UsageStore } from "@/server/analytics/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

export function createUsageStore(cookies: CookieStore, env: AccessEnv = process.env): UsageStore {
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

    async usageTotals(window): Promise<UsageRow[]> {
      const { data, error } = await client().rpc("usage_analytics", {
        p_week_start: window.weekStart,
        p_month_start: window.monthStart,
      });
      if (error) throw new Error("could not read usage analytics");
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        eventName: String(row.event),
        thisWeek: Number(row.this_week),
        last30Days: Number(row.last_30_days),
        total: Number(row.total),
      }));
    },
  };
}
