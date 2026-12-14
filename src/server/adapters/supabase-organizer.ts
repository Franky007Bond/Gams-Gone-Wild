// Supabase adapter for the Organizer console (REQ-016; SC-001, SC-003, SC-016, SC-019).
// Server-only. Every read and write runs under the Organizer's own cookie session, so the
// row-level policies apply on top of the explicit filters below: only an Organizer can read a
// pending item, update, approve, or delete a row, and read the flag table. The group health
// figures come from `public.group_health`, which refuses a caller who is not an Organizer. No
// service-role client is used here.
import { createServerClient } from "@supabase/ssr";
import type { HealthFigures } from "@/domain/health";
import type { MotivationAdminRow } from "@/domain/motivation-admin";
import type { OrganizerStore } from "@/server/organizer/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column lists: author and approver never reach the Organizer model by accident.
const MOTIVATION_COLUMNS = "id, kind, body, attribution, video_url, status";

function uniqueIds(rows: readonly Record<string, unknown>[], column: string): string[] {
  return [...new Set(rows.map((row) => String(row[column])))];
}

export function createOrganizerStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): OrganizerStore {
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

  /** Ids of items or resources that have an open flag. Ids only. */
  async function openFlagIds(column: "motivation_item_id" | "resource_id"): Promise<string[]> {
    const { data, error } = await client()
      .from("content_flags")
      .select(column)
      .not(column, "is", null)
      .is("resolved_at", null);
    if (error) throw new Error("could not read flags");
    return uniqueIds((data ?? []) as unknown as Record<string, unknown>[], column);
  }

  async function countPending(table: "motivation_items" | "resources"): Promise<number> {
    const { count, error } = await client()
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (error) throw new Error("could not count suggestions");
    return count ?? 0;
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

    async listPendingMotivation() {
      const { data, error } = await client()
        .from("motivation_items")
        .select(MOTIVATION_COLUMNS)
        .eq("status", "pending")
        .in("kind", ["video", "quote"])
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not read suggestions");
      return (data ?? []) as unknown as MotivationAdminRow[];
    },

    async listFlaggedVideos() {
      const ids = await openFlagIds("motivation_item_id");
      if (ids.length === 0) return [];
      const { data, error } = await client()
        .from("motivation_items")
        .select(MOTIVATION_COLUMNS)
        .in("id", ids)
        .eq("status", "approved")
        .eq("kind", "video")
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not read videos");
      return (data ?? []) as unknown as MotivationAdminRow[];
    },

    async updateMotivation(id, entry, approvedBy) {
      const fields = {
        kind: entry.kind,
        body: entry.body,
        attribution: entry.attribution,
        video_url: entry.videoUrl,
      };
      const change = approvedBy
        ? {
            ...fields,
            status: "approved",
            reviewed_by: approvedBy,
            approved_at: new Date().toISOString(),
          }
        : fields;
      const { data, error } = await client()
        .from("motivation_items")
        .update(change)
        .eq("id", id)
        .eq("status", approvedBy ? "pending" : "approved")
        .in("kind", ["video", "quote"])
        .select("id");
      if (error) throw new Error("could not save item");
      return (data ?? []).length > 0;
    },

    async rejectMotivation(id, reviewerId) {
      const { data, error } = await client()
        .from("motivation_items")
        .update({ status: "rejected", reviewed_by: reviewerId })
        .eq("id", id)
        .eq("status", "pending")
        .select("id");
      if (error) throw new Error("could not reject suggestion");
      return (data ?? []).length > 0;
    },

    async removeMotivation(id) {
      const { data, error } = await client()
        .from("motivation_items")
        .delete()
        .eq("id", id)
        .eq("kind", "video")
        .select("id");
      if (error) throw new Error("could not remove video");
      return (data ?? []).length > 0;
    },

    async resolveMotivationFlags(id) {
      const { error } = await client()
        .from("content_flags")
        .update({ resolved_at: new Date().toISOString() })
        .eq("motivation_item_id", id)
        .is("resolved_at", null);
      if (error) throw new Error("could not clear flags");
    },

    async contentQueueCounts() {
      const [pendingMotivation, pendingResources, videoIds, linkIds] = await Promise.all([
        countPending("motivation_items"),
        countPending("resources"),
        openFlagIds("motivation_item_id"),
        openFlagIds("resource_id"),
      ]);
      return {
        pendingMotivation,
        pendingResources,
        flaggedVideos: videoIds.length,
        flaggedLinks: linkIds.length,
      };
    },

    async healthFigures(window): Promise<HealthFigures> {
      const { data, error } = await client().rpc("group_health", {
        p_week_start: window.weekStart,
        p_week_end: window.weekEnd,
        p_inactive_since: window.inactiveSince,
      });
      if (error) throw new Error("could not read group health");
      const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
      if (!row) throw new Error("could not read group health");
      return {
        members: Number(row.members),
        activeThisWeek: Number(row.active_this_week),
        sessionsThisWeek: Number(row.sessions_this_week),
        minutesThisWeek: Number(row.minutes_this_week),
        sessionsTotal: Number(row.sessions_total),
        minutesTotal: Number(row.minutes_total),
        inactive: Number(row.inactive),
      };
    },
  };
}
