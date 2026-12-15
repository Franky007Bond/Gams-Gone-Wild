// Supabase adapter for the weekly recap (REQ-021; SC-001, SC-004, SC-014). Server-only. It uses
// the service-role client because the recap runs without a member session (scheduled trigger,
// REQ-022) and the unsubscribe link is followed by someone who may not be signed in. Every read
// is scoped to one member by an explicit filter, and the only write turns a member's own weekly
// email setting off, plus the per-week sent record (REQ-022, SC-014).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityRow } from "@/domain/records";
import type { RecapStore } from "@/server/recap/service";
import { createAdminClient } from "./supabase-admin";

// Explicit column list: a column added to the table later never reaches the recap by accident.
const COLUMNS =
  "id, user_id, activity_date, activity_type, duration_minutes, distance_km, elevation_gain_m, effort, notes, imported, only_totals, created_at, updated_at";

/** The situation whose Astro lines the recap draws from (FR-12.1 names no recap situation). */
export const RECAP_ASTRO_SITUATION = "home";

export function createRecapStore(client: SupabaseClient = createAdminClient()): RecapStore {
  return {
    async listOptedInMembers() {
      const { data, error } = await client
        .from("member_settings")
        .select("user_id")
        .eq("weekly_email_opt_in", true);
      if (error) throw new Error("could not list members");
      const members = [];
      for (const row of data ?? []) {
        const userId = String(row.user_id);
        const { data: found, error: userError } = await client.auth.admin.getUserById(userId);
        if (userError) throw new Error("could not read a member address");
        const email = found.user?.email;
        if (email) members.push({ id: userId, email });
      }
      return members;
    },

    async listOwnActivities(userId) {
      const { data, error } = await client
        .from("activities")
        .select(COLUMNS)
        .eq("user_id", userId)
        .order("activity_date", { ascending: false });
      if (error) throw new Error("could not list activities");
      return (data ?? []) as unknown as ActivityRow[];
    },

    async listAstroLines() {
      const { data, error } = await client
        .from("astro_lines")
        .select("body")
        .eq("situation", RECAP_ASTRO_SITUATION)
        .eq("active", true);
      if (error) throw new Error("could not list Astro lines");
      return (data ?? []).map((row) => String(row.body));
    },

    async listSentMemberIds(week) {
      const { data, error } = await client
        .from("recap_sent")
        .select("user_id")
        .eq("iso_year", week.year)
        .eq("iso_week", week.week);
      if (error) throw new Error("could not read the sent record");
      return new Set((data ?? []).map((row) => String(row.user_id)));
    },

    async recordSent(userId, week) {
      // The primary key is (user, year, week): a second write for the same week changes nothing.
      const { error } = await client
        .from("recap_sent")
        .upsert(
          { user_id: userId, iso_year: week.year, iso_week: week.week },
          { onConflict: "user_id,iso_year,iso_week", ignoreDuplicates: true },
        );
      if (error) throw new Error("could not write the sent record");
    },

    async setWeeklyEmail(userId, enabled) {
      const { error } = await client
        .from("member_settings")
        .update({ weekly_email_opt_in: enabled })
        .eq("user_id", userId);
      if (error) throw new Error("could not change the weekly email setting");
    },
  };
}
