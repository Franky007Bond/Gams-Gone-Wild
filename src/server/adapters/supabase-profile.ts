// Supabase adapter for the member's own profile and preferences (REQ-004; SC-001, SC-004).
// Server-only. It runs under the member's own cookie session, so the row-level policies on
// public.profiles and public.member_settings apply on top of the explicit `id` / `user_id` filters
// below: two independent checks for every read and write.
import { createServerClient } from "@supabase/ssr";
import type { MemberSettingsRow, ProfileRow } from "@/domain/records";
import type { ProfileStore } from "@/server/profile/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column lists: a column added to a table later never reaches the server model by accident.
const PROFILE_COLUMNS = "id, display_name, avatar_kind, avatar_value, created_at";
const SETTINGS_COLUMNS =
  "user_id, privacy_acknowledged_at, weekly_email_opt_in, quiet_astro, group_comparison, updated_at";

export function createProfileStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): ProfileStore {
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
    async getProfile(userId) {
      const { data, error } = await client()
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error("could not read profile");
      return (data as unknown as ProfileRow | null) ?? null;
    },

    async getSettings(userId) {
      const { data, error } = await client()
        .from("member_settings")
        .select(SETTINGS_COLUMNS)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("could not read settings");
      return (data as unknown as MemberSettingsRow | null) ?? null;
    },

    async saveProfile(userId, draft) {
      // The avatar kind is fixed to emoji here: astro_pose waits for DQ-1 (FR-1.8).
      const { data, error } = await client()
        .from("profiles")
        .upsert(
          {
            id: userId,
            display_name: draft.displayName,
            avatar_kind: "emoji",
            avatar_value: draft.avatar,
          },
          { onConflict: "id" },
        )
        .select(PROFILE_COLUMNS)
        .single();
      if (error || !data) throw new Error("could not save profile");
      return data as unknown as ProfileRow;
    },

    async saveSettings(userId, fields) {
      // Only the fields that were given are written, so a field left out keeps its stored value.
      const row: Record<string, unknown> = { user_id: userId };
      if (fields.weeklyEmailOptIn !== undefined) row.weekly_email_opt_in = fields.weeklyEmailOptIn;
      if (fields.quietAstro !== undefined) row.quiet_astro = fields.quietAstro;
      if (fields.groupComparison !== undefined) row.group_comparison = fields.groupComparison;
      if (fields.privacyAcknowledgedAt !== undefined) {
        row.privacy_acknowledged_at = fields.privacyAcknowledgedAt;
      }
      const { data, error } = await client()
        .from("member_settings")
        .upsert(row, { onConflict: "user_id" })
        .select(SETTINGS_COLUMNS)
        .single();
      if (error || !data) throw new Error("could not save settings");
      return data as unknown as MemberSettingsRow;
    },
  };
}
