// Supabase adapter for motivation items, favorites, suggestions, and flags (REQ-014; SC-001,
// SC-004, SC-016). Server-only. Reads and the member's own writes run under the member's cookie
// session, so the row-level policies apply on top of the explicit filters below: a member reads
// approved items, saves only approved items as favorites, and inserts only pending suggestions of
// their own. Flags are written, and open flags are read as bare ids, with the service role,
// because members may not read the flag table; the reporter comes from the verified session.
import { createServerClient } from "@supabase/ssr";
import type { MotivationRow, SuggestionInput } from "@/domain/motivation";
import type { MotivationStore } from "@/server/motivation/service";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";
import { createAdminClient } from "./supabase-admin";

// Explicit column lists: status, author, and approver never reach the server model by accident.
const ITEM_COLUMNS = "id, kind, body, attribution, video_url, mood_tags";
const UNIQUE_VIOLATION = "23505";
const ASTRO_SITUATION = "motivation";

export function createMotivationStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): MotivationStore {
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
    async listApproved() {
      const { data, error } = await client()
        .from("motivation_items")
        .select(ITEM_COLUMNS)
        .eq("status", "approved");
      if (error) throw new Error("could not read motivation items");
      return (data ?? []) as unknown as MotivationRow[];
    },

    async getApproved(id) {
      const { data, error } = await client()
        .from("motivation_items")
        .select(ITEM_COLUMNS)
        .eq("id", id)
        .eq("status", "approved")
        .maybeSingle();
      if (error) throw new Error("could not read motivation item");
      return (data as unknown as MotivationRow | null) ?? null;
    },

    async listFlaggedItemIds() {
      const { data, error } = await createAdminClient(env)
        .from("content_flags")
        .select("motivation_item_id")
        .not("motivation_item_id", "is", null)
        .is("resolved_at", null);
      if (error) throw new Error("could not read flags");
      return (data ?? []).map((flag) => String(flag.motivation_item_id));
    },

    async listFavoriteIds(userId) {
      const { data, error } = await client()
        .from("favorites")
        .select("motivation_item_id")
        .eq("user_id", userId);
      if (error) throw new Error("could not read favorites");
      return (data ?? []).map((favorite) => String(favorite.motivation_item_id));
    },

    async listFavorites(userId) {
      const { data, error } = await client()
        .from("favorites")
        .select("motivation_item_id, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw new Error("could not read favorites");
      const ids = (data ?? []).map((favorite) => String(favorite.motivation_item_id));
      if (ids.length === 0) return [];
      const items = await client()
        .from("motivation_items")
        .select(ITEM_COLUMNS)
        .in("id", ids)
        .eq("status", "approved");
      if (items.error) throw new Error("could not read motivation items");
      const byId = new Map(
        ((items.data ?? []) as unknown as MotivationRow[]).map((row) => [row.id, row]),
      );
      // Keep the newest favorite first; an item that is no longer approved drops out.
      return ids.flatMap((id) => byId.get(id) ?? []);
    },

    async addFavorite(userId, itemId) {
      const { error } = await client()
        .from("favorites")
        .insert({ user_id: userId, motivation_item_id: itemId });
      if (!error) return { created: true };
      if (error.code === UNIQUE_VIOLATION) return { created: false };
      throw new Error("could not save favorite");
    },

    async removeFavorite(userId, itemId) {
      const { error } = await client()
        .from("favorites")
        .delete()
        .eq("user_id", userId)
        .eq("motivation_item_id", itemId);
      if (error) throw new Error("could not remove favorite");
    },

    async flagItem(itemId, source, reportedBy) {
      const admin = createAdminClient(env);
      const open = await admin
        .from("content_flags")
        .select("id")
        .eq("motivation_item_id", itemId)
        .is("resolved_at", null)
        .limit(1);
      if (open.error) throw new Error("could not read flags");
      if ((open.data ?? []).length > 0) return;
      const { error } = await admin
        .from("content_flags")
        .insert({ motivation_item_id: itemId, source, reported_by: reportedBy });
      if (error) throw new Error("could not save flag");
    },

    async createSuggestion(userId: string, suggestion: SuggestionInput) {
      const { error } = await client().from("motivation_items").insert({
        kind: suggestion.kind,
        body: suggestion.body,
        attribution: suggestion.attribution,
        video_url: suggestion.videoUrl,
        status: "pending",
        suggested_by: userId,
      });
      if (error) throw new Error("could not save suggestion");
    },

    async listAstroLines() {
      const { data, error } = await client()
        .from("astro_lines")
        .select("body")
        .eq("situation", ASTRO_SITUATION)
        .eq("active", true);
      if (error) throw new Error("could not read astro lines");
      return (data ?? []).map((line) => String(line.body));
    },
  };
}
