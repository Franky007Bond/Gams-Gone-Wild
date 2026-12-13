// Supabase adapter for the group challenge (REQ-012; SC-001, SC-004). Server-only. Reads and
// Organizer writes run under the member's own cookie session, so the row-level policies on
// public.group_challenges apply on top of the checks in the service. Recording a reached target
// is a server-only write and uses the service-role client.
import { createServerClient } from "@supabase/ssr";
import type { GroupPeriodTotals } from "@/domain/challenges";
import type { ChallengeRow } from "@/domain/records";
import {
  DeniedError,
  type ChallengeReachedStore,
  type ChallengeStore,
} from "@/server/challenges/service";
import { createAdminClient } from "./supabase-admin";
import {
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type AccessEnv,
  type CookieStore,
} from "./supabase-access";

const CHALLENGE_COLUMNS =
  "id, metric, target, period_start, period_end, status, target_reached_at, ended_at, created_at";

/** Postgres "insufficient privilege": the database refused the write for lack of permission. */
const INSUFFICIENT_PRIVILEGE = "42501";

export function createChallengeStore(
  cookies: CookieStore,
  env: AccessEnv = process.env,
): ChallengeStore {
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

    async getActive() {
      const { data, error } = await client()
        .from("group_challenges")
        .select(CHALLENGE_COLUMNS)
        .eq("status", "active")
        .maybeSingle();
      if (error) throw new Error("could not read the challenge");
      return (data as unknown as ChallengeRow | null) ?? null;
    },

    async listEnded(limit) {
      const { data, error } = await client()
        .from("group_challenges")
        .select(CHALLENGE_COLUMNS)
        .eq("status", "ended")
        .order("ended_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error("could not list challenges");
      return (data ?? []) as unknown as ChallengeRow[];
    },

    async periodTotals(challengeId): Promise<GroupPeriodTotals> {
      const { data, error } = await client().rpc("group_challenge_progress", {
        p_challenge_id: challengeId,
      });
      if (error) throw new Error("could not read challenge progress");
      const row = (Array.isArray(data) ? data[0] : data) as
        | {
            sessions: number | string;
            minutes: number | string;
            ascent_m: number | string;
            distance_km: number | string;
          }
        | undefined;
      return {
        sessions: Number(row?.sessions ?? 0),
        minutes: Number(row?.minutes ?? 0),
        ascentM: Number(row?.ascent_m ?? 0),
        distanceKm: Number(row?.distance_km ?? 0),
      };
    },

    async replaceActive(draft) {
      // One database function: it ends the active challenge and starts the new one in a single
      // transaction, and refuses anyone who is not an Organizer.
      const supabase = client();
      const { data: id, error } = await supabase.rpc("start_group_challenge", {
        p_metric: draft.metric,
        p_target: draft.target,
        p_period_start: draft.periodStart,
        p_period_end: draft.periodEnd,
      });
      if (error) {
        if (error.code === INSUFFICIENT_PRIVILEGE) throw new DeniedError();
        throw new Error("could not start the challenge");
      }
      const { data, error: readError } = await supabase
        .from("group_challenges")
        .select(CHALLENGE_COLUMNS)
        .eq("id", id as string)
        .single();
      if (readError || !data) throw new Error("could not read the challenge");
      return data as unknown as ChallengeRow;
    },

    async end(id) {
      const { data, error } = await client()
        .from("group_challenges")
        .update({ status: "ended", ended_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", "active")
        .select(CHALLENGE_COLUMNS)
        .maybeSingle();
      if (error) {
        if (error.code === INSUFFICIENT_PRIVILEGE) throw new DeniedError();
        throw new Error("could not end the challenge");
      }
      return (data as unknown as ChallengeRow | null) ?? null;
    },
  };
}

export function createChallengeReachedStore(
  env: Record<string, string | undefined> = process.env,
): ChallengeReachedStore {
  return {
    async claimReached(challengeId) {
      // One conditional update: it matches only while the target has not been recorded and the
      // challenge is still active, so of two saves racing each other only one gets a row back.
      const { data, error } = await createAdminClient(env)
        .from("group_challenges")
        .update({ target_reached_at: new Date().toISOString() })
        .eq("id", challengeId)
        .eq("status", "active")
        .is("target_reached_at", null)
        .select("id");
      if (error) throw new Error("could not record the reached target");
      return (data ?? []).length > 0;
    },
  };
}
