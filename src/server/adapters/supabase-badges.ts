// Supabase adapter for badges (REQ-012; SC-001, SC-004). Server-only. Reads run under the member's
// own cookie session, so row-level policies apply on top of the explicit `user_id` filters. Awards
// and the group-wide reads they need use the service-role client, which bypasses row-level
// security: it is used only here, only for insert-only awards and for totals and flags.
import { createServerClient } from "@supabase/ssr";
import { everyoneActiveInSomeWeek, type GroupFacts } from "@/domain/badges";
import { toOwnActivityView } from "@/domain/mappers";
import type { ActivityRow, BadgeCatalogueRow } from "@/domain/records";
import type { BadgeAwardStore, BadgeReadStore } from "@/server/badges/service";
import { createAdminClient } from "./supabase-admin";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column lists: a column added to a table later never reaches the server model by accident.
const CATALOGUE_COLUMNS =
  "key, family, name, description, criterion, threshold, sort_order, active";
const ACTIVITY_COLUMNS =
  "id, user_id, activity_date, activity_type, duration_minutes, distance_km, elevation_gain_m, effort, notes, imported, only_totals, created_at, updated_at";

export function createBadgeReadStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): BadgeReadStore {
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

  async function countOf(query: PromiseLike<{ count: number | null; error: unknown }>) {
    const { count, error } = await query;
    if (error) throw new Error("could not count");
    return count ?? 0;
  }

  return {
    async readCatalogue() {
      const { data, error } = await client()
        .from("badge_catalogue")
        .select(CATALOGUE_COLUMNS)
        .eq("active", true)
        .order("sort_order", { ascending: true });
      if (error) throw new Error("could not read the badge catalogue");
      return (data ?? []) as unknown as BadgeCatalogueRow[];
    },

    async readMemberFacts(userId) {
      const supabase = client();
      const { data, error } = await supabase
        .from("activities")
        .select(ACTIVITY_COLUMNS)
        .eq("user_id", userId)
        .order("activity_date", { ascending: false });
      if (error) throw new Error("could not list activities");
      const sessions = ((data ?? []) as unknown as ActivityRow[]).map(toOwnActivityView);

      const [cheersGiven, favoritesSaved, motivationApproved, resourcesApproved] =
        await Promise.all([
          countOf(
            supabase
              .from("cheers")
              .select("id", { count: "exact", head: true })
              .eq("user_id", userId),
          ),
          countOf(
            supabase
              .from("favorites")
              .select("motivation_item_id", { count: "exact", head: true })
              .eq("user_id", userId),
          ),
          countOf(
            supabase
              .from("motivation_items")
              .select("id", { count: "exact", head: true })
              .eq("suggested_by", userId)
              .eq("status", "approved"),
          ),
          countOf(
            supabase
              .from("resources")
              .select("id", { count: "exact", head: true })
              .eq("suggested_by", userId)
              .eq("status", "approved"),
          ),
        ]);
      return {
        sessions,
        cheersGiven,
        favoritesSaved,
        approvedSuggestions: motivationApproved + resourcesApproved,
      };
    },

    async listEarned(userId) {
      const { data, error } = await client()
        .from("user_badges")
        .select("badge_key, earned_at")
        .eq("user_id", userId);
      if (error) throw new Error("could not list badges");
      return new Map((data ?? []).map((row) => [row.badge_key as string, row.earned_at as string]));
    },

    async listEarnedGroup() {
      const { data, error } = await client().from("group_badges").select("badge_key, earned_at");
      if (error) throw new Error("could not list group badges");
      return new Map((data ?? []).map((row) => [row.badge_key as string, row.earned_at as string]));
    },

    async listUnseen(userId) {
      const { data, error } = await client()
        .from("user_badges")
        .select("badge_key")
        .eq("user_id", userId)
        .is("seen_at", null)
        .order("earned_at", { ascending: true });
      if (error) throw new Error("could not list unseen badges");
      return (data ?? []).map((row) => row.badge_key as string);
    },
  };
}

export function createBadgeAwardStore(
  env: Record<string, string | undefined> = process.env,
): BadgeAwardStore {
  return {
    async readGroupFacts() {
      const admin = createAdminClient(env);
      const [activities, profiles, reached] = await Promise.all([
        admin
          .from("activities")
          .select("user_id, activity_date, duration_minutes, elevation_gain_m"),
        admin.from("profiles").select("id"),
        admin
          .from("group_challenges")
          .select("id")
          .not("target_reached_at", "is", null)
          .order("target_reached_at", { ascending: false })
          .limit(1),
      ]);
      if (activities.error || profiles.error || reached.error) {
        throw new Error("could not read group facts");
      }
      const rows = activities.data ?? [];
      const facts: GroupFacts = {
        ascentM: rows.reduce((sum, row) => sum + ((row.elevation_gain_m as number | null) ?? 0), 0),
        minutes: rows.reduce((sum, row) => sum + (row.duration_minutes as number), 0),
        everyoneActive: everyoneActiveInSomeWeek(
          (profiles.data ?? []).map((row) => row.id as string),
          rows.map((row) => ({ userId: row.user_id as string, date: row.activity_date as string })),
        ),
        challengeCompleted: (reached.data ?? []).length > 0,
      };
      return { facts, challengeId: ((reached.data ?? [])[0]?.id as string | undefined) ?? null };
    },

    async awardMember(userId, keys) {
      // Insert-only. `ignoreDuplicates` turns an existing award into a no-op, and the rows that come
      // back are exactly the ones this call created. `userId` is the verified member's id.
      const { data, error } = await createAdminClient(env)
        .from("user_badges")
        .upsert(
          keys.map((key) => ({ user_id: userId, badge_key: key })),
          { onConflict: "user_id,badge_key", ignoreDuplicates: true },
        )
        .select("badge_key");
      if (error) throw new Error("could not award badges");
      return (data ?? []).map((row) => row.badge_key as string);
    },

    async awardGroup(awards) {
      const { data, error } = await createAdminClient(env)
        .from("group_badges")
        .upsert(
          awards.map(({ key, challengeId }) => ({ badge_key: key, challenge_id: challengeId })),
          { onConflict: "badge_key", ignoreDuplicates: true },
        )
        .select("badge_key");
      if (error) throw new Error("could not award group badges");
      return (data ?? []).map((row) => row.badge_key as string);
    },

    async markSeen(userId, keys) {
      if (keys.length === 0) return;
      // `userId` is the verified member's id; only that member's still-unseen rows change.
      const { error } = await createAdminClient(env)
        .from("user_badges")
        .update({ seen_at: new Date().toISOString() })
        .eq("user_id", userId)
        .in("badge_key", [...keys])
        .is("seen_at", null);
      if (error) throw new Error("could not mark badges as seen");
    },
  };
}
