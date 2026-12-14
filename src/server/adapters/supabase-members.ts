// Supabase adapter for Organizer member administration (REQ-005; SC-001, SC-004, SC-018).
// Server-only. Reads and the invite-code write run under the member's own cookie session, so the
// row-level policies apply on top of the service checks. Removal is a server-only operation and
// uses the service-role client.
import { createServerClient } from "@supabase/ssr";
import {
  DeniedError,
  type MemberAdminStore,
  type MemberRemovalStore,
} from "@/server/members/service";
import { createAdminClient } from "./supabase-admin";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

export function createMemberAdminStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): MemberAdminStore {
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

    async getInvite() {
      // The policy lets only Organizers read this row; anyone else gets no row back.
      const { data, error } = await client()
        .from("group_settings")
        .select("invite_code, invite_code_updated_at")
        .maybeSingle();
      if (error) throw new Error("could not read the invite code");
      if (!data) throw new DeniedError();
      return { code: data.invite_code as string, updatedAt: data.invite_code_updated_at as string };
    },

    async setInviteCode(code) {
      const { data, error } = await client()
        .from("group_settings")
        .update({ invite_code: code, invite_code_updated_at: new Date().toISOString() })
        .eq("id", true)
        .select("id");
      if (error) throw new Error("could not save the invite code");
      // A row-level policy that refuses the caller hides the row instead of raising an error.
      if (!data || data.length === 0) throw new DeniedError();
    },

    async listMembers() {
      const supabase = client();
      const [profiles, organizers] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, display_name, avatar_kind, avatar_value, created_at")
          .order("created_at", { ascending: true }),
        supabase.from("organizers").select("user_id"),
      ]);
      if (profiles.error || organizers.error) throw new Error("could not list members");
      const organizerIds = new Set((organizers.data ?? []).map((row) => row.user_id as string));
      return (profiles.data ?? []).map((row) => ({
        id: row.id as string,
        displayName: row.display_name as string,
        avatar: {
          kind: row.avatar_kind as "emoji" | "astro_pose",
          value: row.avatar_value as string,
        },
        joinedAt: row.created_at as string,
        isOrganizer: organizerIds.has(row.id as string),
      }));
    },
  };
}

export function createMemberRemovalStore(env: AccessEnv = process.env): MemberRemovalStore {
  return {
    async deleteMember(userId) {
      // Deleting the Auth user ends its sessions: the server verifies every request with Supabase
      // Auth (getUser), which no longer knows the user. Foreign keys then remove the profile and
      // everything that hangs off it (SC-018).
      const { error } = await createAdminClient(env).auth.admin.deleteUser(userId);
      if (!error) return true;
      if (error.code === "user_not_found") return false;
      throw new Error("could not remove the member");
    },
  };
}
