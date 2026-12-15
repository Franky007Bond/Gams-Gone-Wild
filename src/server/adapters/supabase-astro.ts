// Supabase adapter for the Astro message library (REQ-017; SC-001, SC-004, SC-016). Server-only.
// Every read and write runs under the caller's cookie session, so the row-level policies apply on
// top of the explicit filters below: a member reads live lines only, and only an Organizer can
// insert, update, or delete a line.
import { createServerClient } from "@supabase/ssr";
import type { AstroLineRow } from "@/domain/astro-lines";
import type { AstroAdminStore, AstroStore } from "@/server/astro/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

// Explicit column list: the seed key and timestamps never reach a view by accident.
const COLUMNS = "id, situation, body, pose, active";

export function createAstroStores(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): { store: AstroStore; admin: AstroAdminStore } {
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

  const store: AstroStore = {
    async isOrganizer(userId) {
      const { data, error } = await client()
        .from("organizers")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error("could not check the role");
      return data !== null;
    },

    async listLive() {
      const { data, error } = await client()
        .from("astro_lines")
        .select(COLUMNS)
        .eq("active", true)
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not read Astro lines");
      return (data ?? []) as unknown as AstroLineRow[];
    },
  };

  const admin: AstroAdminStore = {
    async listAll() {
      const { data, error } = await client()
        .from("astro_lines")
        .select(COLUMNS)
        .order("situation", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw new Error("could not read Astro lines");
      return (data ?? []) as unknown as AstroLineRow[];
    },

    async create(entry) {
      const { error } = await client().from("astro_lines").insert(entry);
      if (error) throw new Error("could not add Astro line");
    },

    async update(id, entry) {
      const { data, error } = await client()
        .from("astro_lines")
        .update(entry)
        .eq("id", id)
        .select("id");
      if (error) throw new Error("could not save Astro line");
      return (data ?? []).length > 0;
    },

    async remove(id) {
      const { data, error } = await client().from("astro_lines").delete().eq("id", id).select("id");
      if (error) throw new Error("could not remove Astro line");
      return (data ?? []).length > 0;
    },
  };

  return { store, admin };
}
