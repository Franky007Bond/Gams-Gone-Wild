// Application commands for the group challenge (OD-003). Called by Server Components and Server
// Actions. Each one verifies the member first (SC-001), reads only the fields it names from the
// form (SC-002), and returns view models, never rows (SC-003). Writes are Organizer-only.
import { cookies } from "next/headers";
import type { ChallengeFormState, ChallengeFormValues, ChallengesView } from "@/domain/challenges";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import type { ActivityEffects } from "@/server/activities/service";
import {
  createChallengeReachedStore,
  createChallengeStore,
} from "@/server/adapters/supabase-challenges";
import {
  createChallengeEffects,
  endChallenge,
  readChallenges,
  startChallenge,
  type ChallengeDeps,
  type EndChallengeResult,
} from "./service";

async function deps(): Promise<ChallengeDeps> {
  const store = await cookies();
  return {
    store: createChallengeStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    reached: createChallengeReachedStore(),
    now: () => new Date(),
  };
}

/** FR-4.21: the challenge and its history, or null when nobody is signed in (home stays open). */
export async function readChallengesIfSignedIn(): Promise<ChallengesView | null> {
  const member = await getCurrentMember();
  return member ? readChallenges(await deps()) : null;
}

/** For the Organizer page: the verified member's challenges plus whether they are an Organizer. */
export async function readChallengeAdmin(): Promise<{
  isOrganizer: boolean;
  view: ChallengesView;
}> {
  const member = await requireMember();
  const d = await deps();
  return { isOrganizer: await d.store.isOrganizer(member.id), view: await readChallenges(d) };
}

function typedValues(formData: FormData): ChallengeFormValues {
  const values: ChallengeFormValues = {};
  for (const key of ["metric", "target", "periodStart", "periodEnd"] as const) {
    const value = formData.get(key);
    if (typeof value === "string") values[key] = value;
  }
  return values;
}

/** The challenge form (FR-4.20, FR-4.23). Reads only the four fields it names. */
export async function submitChallenge(formData: FormData): Promise<ChallengeFormState> {
  const member = await requireMember();
  try {
    const result = await startChallenge(await deps(), member, {
      metric: formData.get("metric"),
      target: formData.get("target"),
      periodStart: formData.get("periodStart"),
      periodEnd: formData.get("periodEnd"),
    });
    if (result.status === "saved") return result;
    if (result.status === "invalid") {
      return { status: "invalid", errors: result.errors, values: typedValues(formData) };
    }
    return { status: result.status, values: typedValues(formData) };
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}

/** End the active challenge (FR-4.23). */
export async function submitChallengeEnd(id: string): Promise<EndChallengeResult> {
  const member = await requireMember();
  try {
    return await endChallenge(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** The target-reached step that runs after an activity change (FR-4.22). Wired in by activities. */
export async function challengeEffects(): Promise<ActivityEffects> {
  return createChallengeEffects(await deps());
}
