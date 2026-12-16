// Supabase adapter for member export (REQ-018; SC-001, SC-013). Server-only. Reads run under the
// member's own cookie session, so the row-level policies apply on top of the explicit `user_id`
// filters below: two independent checks that only the caller's own rows are returned. Deletion
// itself is `createMemberRemovalStore` (service role, SC-004).
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ExportActivitySource,
  ExportFavoriteSource,
  ExportGoalSource,
} from "@/domain/account";
import type { AccountStore } from "@/server/account/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column lists: a column added to a table later never reaches the export by accident.
const ACTIVITY_COLUMNS =
  "activity_date, activity_type, duration_minutes, distance_km, elevation_gain_m, effort, notes, imported, only_totals, created_at";
const GOAL_COLUMNS = "metric, target, paused, created_at";
const ITEM_COLUMNS = "id, kind, body, attribution, video_url";

export function createAccountStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
  /** Test seam: a client that already holds a member's session (local-stack tests). */
  makeClient?: () => SupabaseClient,
): AccountStore {
  const config = readAccessConfig(env);

  function client(): SupabaseClient {
    if (makeClient) return makeClient();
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

    async listOwnActivities(userId) {
      const { data, error } = await client()
        .from("activities")
        .select(ACTIVITY_COLUMNS)
        .eq("user_id", userId)
        .order("activity_date", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not list activities");
      return (data ?? []) as unknown as ExportActivitySource[];
    },

    async listOwnGoals(userId) {
      const { data, error } = await client()
        .from("weekly_goals")
        .select(GOAL_COLUMNS)
        .eq("user_id", userId)
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not list goals");
      return (data ?? []) as unknown as ExportGoalSource[];
    },

    async listOwnFavorites(userId) {
      const supabase = client();
      const saved = await supabase
        .from("favorites")
        .select("motivation_item_id, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true });
      if (saved.error) throw new Error("could not list favorites");
      const rows = saved.data ?? [];
      if (rows.length === 0) return [];
      const items = await supabase
        .from("motivation_items")
        .select(ITEM_COLUMNS)
        .in(
          "id",
          rows.map((row) => String(row.motivation_item_id)),
        )
        .eq("status", "approved");
      if (items.error) throw new Error("could not read motivation items");
      const byId = new Map((items.data ?? []).map((row) => [String(row.id), row]));
      // An item that is no longer approved is no longer readable by members, so it drops out.
      return rows.flatMap((row): ExportFavoriteSource[] => {
        const item = byId.get(String(row.motivation_item_id));
        if (!item) return [];
        return [
          {
            saved_at: String(row.created_at),
            kind: String(item.kind),
            body: String(item.body),
            attribution: (item.attribution as string | null) ?? null,
            video_url: (item.video_url as string | null) ?? null,
          },
        ];
      });
    },
  };
}
