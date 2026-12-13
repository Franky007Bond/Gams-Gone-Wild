// Supabase adapter for the analysis read model (REQ-010; SC-001, SC-004). Server-only. It runs
// under the member's own cookie session: the activity reads are scoped to the member by the
// row-level policies and by the explicit filter, and the group averages come from a database
// function that returns averages only.
import { createServerClient } from "@supabase/ssr";
import type { ActivityRow, GroupWeeklyAverageRow } from "@/domain/records";
import type { AnalysisStore } from "@/server/analysis/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column list: a column added to the table later never reaches the server model by accident.
const COLUMNS =
  "id, user_id, activity_date, activity_type, duration_minutes, distance_km, elevation_gain_m, effort, notes, imported, only_totals, created_at, updated_at";

export function createAnalysisStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): AnalysisStore {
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
    async listOwnActivities(userId) {
      const { data, error } = await client()
        .from("activities")
        .select(COLUMNS)
        .eq("user_id", userId)
        .order("activity_date", { ascending: false });
      if (error) throw new Error("could not list activities");
      return (data ?? []) as unknown as ActivityRow[];
    },

    async getGroupComparison(userId) {
      const { data, error } = await client()
        .from("member_settings")
        .select("group_comparison")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("could not read settings");
      return data?.group_comparison === true;
    },

    async setGroupComparison(userId, enabled) {
      const { error } = await client()
        .from("member_settings")
        .upsert({ user_id: userId, group_comparison: enabled }, { onConflict: "user_id" });
      if (error) throw new Error("could not save setting");
    },

    async groupWeeklyAverages(from, to) {
      const { data, error } = await client().rpc("group_weekly_averages", {
        p_from: from,
        p_to: to,
      });
      if (error) throw new Error("could not read group averages");
      return (data ?? []) as unknown as GroupWeeklyAverageRow[];
    },
  };
}
