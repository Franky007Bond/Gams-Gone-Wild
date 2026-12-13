// Application commands for weekly goals (OD-003). Called by Server Components and Server Actions.
// Each one verifies the member first (SC-001), reads only the fields it names from the form
// (SC-002), and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type { ActivityEffects } from "@/server/activities/service";
import type { GoalFormState, GoalFormValues, GoalsView } from "@/domain/goals";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import { createGoalStore } from "@/server/adapters/supabase-goals";
import {
  createGoalEffects,
  pauseGoal,
  readGoals,
  removeGoal,
  saveGoal,
  type GoalChangeResult,
  type GoalDeps,
} from "./service";

async function deps(): Promise<GoalDeps> {
  const store = await cookies();
  return {
    store: createGoalStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    now: () => new Date(),
  };
}

/**
 * For the home screen, which stays reachable without a session (it has always been the shell
 * placeholder): the member's goals, or null when nobody is signed in. Never redirects, and never
 * reads anything without a verified member (SC-001). Throws when persistence is unavailable.
 */
export async function readGoalsIfSignedIn(): Promise<GoalsView | null> {
  const member = await getCurrentMember();
  return member ? readGoals(await deps(), member) : null;
}

/** The typed text, for handing back when a goal is rejected. Non-text entries are dropped. */
function typedValues(formData: FormData): GoalFormValues {
  const values: GoalFormValues = {};
  for (const key of ["metric", "target"] as const) {
    const value = formData.get(key);
    if (typeof value === "string") values[key] = value;
  }
  return values;
}

/** For the home screen and the goals page. Throws when persistence is unavailable. */
export async function readOwnGoals(): Promise<GoalsView> {
  const member = await requireMember();
  return readGoals(await deps(), member);
}

/** The goal form (FR-4.15, FR-4.18). Reads only `metric` and `target`. */
export async function submitGoal(formData: FormData): Promise<GoalFormState> {
  const member = await requireMember();
  try {
    const result = await saveGoal(await deps(), member, {
      metric: formData.get("metric"),
      target: formData.get("target"),
    });
    if (result.status === "saved") return result;
    if (result.status === "invalid") {
      return { status: "invalid", errors: result.errors, values: typedValues(formData) };
    }
    return { status: "unavailable", values: typedValues(formData) };
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}

/** Pause or resume one of the member's own goals (FR-4.18). */
export async function submitGoalPause(id: string, formData: FormData): Promise<GoalChangeResult> {
  const member = await requireMember();
  try {
    return await pauseGoal(await deps(), member, id, formData.get("paused"));
  } catch {
    return { status: "unavailable" };
  }
}

/** Remove one of the member's own goals (FR-4.18). */
export async function submitGoalRemove(id: string): Promise<GoalChangeResult> {
  const member = await requireMember();
  try {
    return await removeGoal(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** The goal-reaction step that runs after an activity change (FR-4.17). Wired in by activities. */
export async function goalEffects(): Promise<ActivityEffects> {
  return createGoalEffects(await deps());
}
