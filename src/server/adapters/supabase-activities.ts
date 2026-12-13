// Supabase adapter for activities (REQ-007; SC-001, SC-004). Server-only. It runs under the
// member's own cookie session, so the row-level policies on public.activities apply on top of the
// explicit `user_id` filters below: two independent checks for every read and write.
import { createServerClient } from "@supabase/ssr";
import type { ActivityDraft } from "@/domain/activity";
import type { ActivityRow } from "@/domain/records";
import type { ActivityStore } from "@/server/activities/service";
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

function toColumns(draft: ActivityDraft) {
  return {
    activity_date: draft.date,
    activity_type: draft.type,
    duration_minutes: draft.durationMinutes,
    distance_km: draft.distanceKm,
    elevation_gain_m: draft.elevationGainM,
    effort: draft.effort,
    notes: draft.notes,
    only_totals: draft.onlyTotals,
  };
}

export function createActivityStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): ActivityStore {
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
    async insert(userId, draft, options) {
      const { data, error } = await client()
        .from("activities")
        .insert({ user_id: userId, ...toColumns(draft), imported: options.imported })
        .select(COLUMNS)
        .single();
      if (error || !data) throw new Error("could not save activity");
      return data as unknown as ActivityRow;
    },

    async update(userId, id, draft) {
      const { data, error } = await client()
        .from("activities")
        .update(toColumns(draft))
        .eq("id", id)
        .eq("user_id", userId)
        .select(COLUMNS)
        .maybeSingle();
      if (error) throw new Error("could not update activity");
      return (data as unknown as ActivityRow | null) ?? null;
    },

    async remove(userId, id) {
      const { data, error } = await client()
        .from("activities")
        .delete()
        .eq("id", id)
        .eq("user_id", userId)
        .select("id");
      if (error) throw new Error("could not delete activity");
      return (data ?? []).length > 0;
    },

    async get(userId, id) {
      const { data, error } = await client()
        .from("activities")
        .select(COLUMNS)
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("could not read activity");
      return (data as unknown as ActivityRow | null) ?? null;
    },

    async listOwn(userId) {
      const { data, error } = await client()
        .from("activities")
        .select(COLUMNS)
        .eq("user_id", userId)
        .order("activity_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw new Error("could not list activities");
      return (data ?? []) as unknown as ActivityRow[];
    },
  };
}
