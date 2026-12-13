// Supabase adapter for the group feed and cheers (REQ-013; SC-001, SC-004). Server-only. It runs
// under the member's own cookie session. Activities are read through the masked
// public.feed_activities view (only-totals activities of other members arrive without type and
// notes, and effort is never exposed), totals and weekly figures through group-level views and
// functions, and a cheer is written only for the caller. The row-level policies on public.cheers
// apply on top of the explicit `user_id` filters below.
import { createServerClient } from "@supabase/ssr";
import type {
  CheerRow,
  FeedActivityRow,
  GroupTotalsRow,
  GroupWeekRow,
  ProfileRow,
} from "@/domain/records";
import type { FeedStore } from "@/server/feed/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column lists: a column added later never reaches the server model by accident.
const FEED_COLUMNS =
  "id, user_id, activity_date, created_at, duration_minutes, distance_km, elevation_gain_m, imported, activity_type, notes";
const PROFILE_COLUMNS = "id, display_name, avatar_kind, avatar_value, created_at";
const CHEER_COLUMNS = "activity_id, user_id, reaction";
const TOTALS_COLUMNS = "sessions, total_minutes, total_ascent_m, total_distance_km";
const UNIQUE_VIOLATION = "23505";

export function createFeedStore(cookies: CookieStore, env: AccessEnv = process.env): FeedStore {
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

  async function changeReaction(userId: string, activityId: string, reaction: string) {
    const { data, error } = await client()
      .from("cheers")
      .update({ reaction })
      .eq("activity_id", activityId)
      .eq("user_id", userId)
      .select("activity_id");
    if (error) throw new Error("could not change cheer");
    return (data ?? []).length > 0;
  }

  return {
    async listFeed(limit) {
      const { data, error } = await client()
        .from("feed_activities")
        .select(FEED_COLUMNS)
        .order("activity_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error("could not read feed");
      return (data ?? []) as unknown as FeedActivityRow[];
    },

    async getFeedActivity(id) {
      const { data, error } = await client()
        .from("feed_activities")
        .select(FEED_COLUMNS)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("could not read activity");
      return (data as unknown as FeedActivityRow | null) ?? null;
    },

    async listProfiles(ids) {
      if (ids.length === 0) return [];
      const { data, error } = await client().from("profiles").select(PROFILE_COLUMNS).in("id", ids);
      if (error) throw new Error("could not read profiles");
      return (data ?? []) as unknown as ProfileRow[];
    },

    async listCheers(activityIds) {
      if (activityIds.length === 0) return [];
      const { data, error } = await client()
        .from("cheers")
        .select(CHEER_COLUMNS)
        .in("activity_id", activityIds);
      if (error) throw new Error("could not read cheers");
      return (data ?? []) as unknown as CheerRow[];
    },

    async setCheer(userId, activityId, reaction) {
      // Change first: an existing cheer keeps its row. Otherwise insert; if a second tap raced in
      // and the unique (activity, member) rule fired, change that one instead of failing.
      if (await changeReaction(userId, activityId, reaction)) return { created: false };
      const { error } = await client()
        .from("cheers")
        .insert({ activity_id: activityId, user_id: userId, reaction });
      if (!error) return { created: true };
      if (error.code === UNIQUE_VIOLATION && (await changeReaction(userId, activityId, reaction))) {
        return { created: false };
      }
      throw new Error("could not save cheer");
    },

    async removeCheer(userId, activityId) {
      const { data, error } = await client()
        .from("cheers")
        .delete()
        .eq("activity_id", activityId)
        .eq("user_id", userId)
        .select("activity_id");
      if (error) throw new Error("could not remove cheer");
      return (data ?? []).length > 0;
    },

    async groupTotals() {
      const { data, error } = await client()
        .from("group_totals")
        .select(TOTALS_COLUMNS)
        .maybeSingle();
      if (error) throw new Error("could not read group totals");
      return (data as unknown as GroupTotalsRow | null) ?? null;
    },

    async groupWeeks(from, to) {
      const { data, error } = await client().rpc("group_weekly_highlights", {
        p_from: from,
        p_to: to,
      });
      if (error) throw new Error("could not read group weeks");
      return (data ?? []) as unknown as GroupWeekRow[];
    },
  };
}
