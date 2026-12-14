// Supabase adapter for resources, suggestions, and broken-link flags (REQ-015; SC-001, SC-004,
// SC-016). Server-only. Reads and every write by a member or an Organizer run under that person's
// cookie session, so the row-level policies apply on top of the explicit filters below: a member
// reads approved rows and inserts only pending suggestions of their own, and only an Organizer can
// update, approve, or delete a row. Flags raised by a member are written, and the open-flag check
// is read, with the service role, because members may not read the flag table; the reporter comes
// from the verified session.
import { createServerClient } from "@supabase/ssr";
import type { ResourceAdminRow, ResourceRow } from "@/domain/resources";
import type { ResourceAdminStore, ResourceStore } from "@/server/resources/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";
import { createAdminClient } from "./supabase-admin";

// Explicit column lists: status, author, and approver never reach the member model by accident.
const MEMBER_COLUMNS = "id, category, title, description, url";
const ADMIN_COLUMNS = `${MEMBER_COLUMNS}, status, suggestion_note`;

export function createResourceStores(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): { store: ResourceStore; admin: ResourceAdminStore } {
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

  const store: ResourceStore = {
    async isOrganizer(userId) {
      const { data, error } = await client()
        .from("organizers")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("could not check the role");
      return data !== null;
    },

    async listApproved() {
      const { data, error } = await client()
        .from("resources")
        .select(MEMBER_COLUMNS)
        .eq("status", "approved")
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not read resources");
      return (data ?? []) as unknown as ResourceRow[];
    },

    async getApproved(id) {
      const { data, error } = await client()
        .from("resources")
        .select(MEMBER_COLUMNS)
        .eq("id", id)
        .eq("status", "approved")
        .maybeSingle();
      if (error) throw new Error("could not read resource");
      return (data as unknown as ResourceRow | null) ?? null;
    },

    async createSuggestion(userId, suggestion) {
      // `description` stays empty: the Organizer writes it when approving. The status is fixed
      // here and also enforced by the insert policy.
      const { error } = await client().from("resources").insert({
        category: suggestion.category,
        title: suggestion.title,
        description: "",
        url: suggestion.url,
        suggestion_note: suggestion.note,
        status: "pending",
        suggested_by: userId,
      });
      if (error) throw new Error("could not save suggestion");
    },

    async flagResource(resourceId, source, reportedBy) {
      const flags = createAdminClient(env);
      const open = await flags
        .from("content_flags")
        .select("id")
        .eq("resource_id", resourceId)
        .is("resolved_at", null)
        .limit(1);
      if (open.error) throw new Error("could not read flags");
      if ((open.data ?? []).length > 0) return;
      const { error } = await flags
        .from("content_flags")
        .insert({ resource_id: resourceId, source, reported_by: reportedBy });
      if (error) throw new Error("could not save flag");
    },
  };

  const admin: ResourceAdminStore = {
    async listAll() {
      const { data, error } = await client()
        .from("resources")
        .select(ADMIN_COLUMNS)
        .in("status", ["pending", "approved"])
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not read resources");
      return (data ?? []) as unknown as ResourceAdminRow[];
    },

    async listFlaggedIds() {
      const { data, error } = await client()
        .from("content_flags")
        .select("resource_id")
        .not("resource_id", "is", null)
        .is("resolved_at", null);
      if (error) throw new Error("could not read flags");
      return (data ?? []).map((flag) => String(flag.resource_id));
    },

    async create(entry, reviewerId) {
      const { error } = await client()
        .from("resources")
        .insert({
          ...entry,
          status: "approved",
          reviewed_by: reviewerId,
          approved_at: new Date().toISOString(),
        });
      if (error) throw new Error("could not add resource");
    },

    async update(id, entry, approvedBy) {
      const change = approvedBy
        ? {
            ...entry,
            status: "approved",
            reviewed_by: approvedBy,
            approved_at: new Date().toISOString(),
          }
        : entry;
      const { data, error } = await client()
        .from("resources")
        .update(change)
        .eq("id", id)
        .eq("status", approvedBy ? "pending" : "approved")
        .select("id");
      if (error) throw new Error("could not save resource");
      return (data ?? []).length > 0;
    },

    async reject(id, reviewerId) {
      const { data, error } = await client()
        .from("resources")
        .update({ status: "rejected", reviewed_by: reviewerId })
        .eq("id", id)
        .eq("status", "pending")
        .select("id");
      if (error) throw new Error("could not reject resource");
      return (data ?? []).length > 0;
    },

    async remove(id) {
      const { data, error } = await client().from("resources").delete().eq("id", id).select("id");
      if (error) throw new Error("could not remove resource");
      return (data ?? []).length > 0;
    },

    async resolveFlags(id) {
      const { error } = await client()
        .from("content_flags")
        .update({ resolved_at: new Date().toISOString() })
        .eq("resource_id", id)
        .is("resolved_at", null);
      if (error) throw new Error("could not clear flags");
    },
  };

  return { store, admin };
}
