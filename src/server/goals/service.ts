// Application rules for weekly goals (REQ-011; FR-4.15-FR-4.19; SC-001, SC-002, SC-003). Depends
// only on the ports below, never on Supabase or Next.js types (DR-2, DR-5). The member id always
// comes from the verified session; nothing in the input can change who owns a goal.
import { utcDate } from "@/domain/activity";
import {
  buildGoalsView,
  isGoalId,
  isNewMilestone,
  parseGoalInput,
  reactionFor,
  type GoalDraft,
  type GoalFieldErrors,
  type GoalItem,
  type GoalProgress,
  type GoalReaction,
  type GoalsView,
  type MilestoneLevel,
} from "@/domain/goals";
import { toOwnActivityView } from "@/domain/mappers";
import type { ActivityRow, GoalRow } from "@/domain/records";
import type { ActivityEffects } from "@/server/activities/service";
import type { SessionUser } from "@/server/access/service";

/**
 * Persistence for goals. Every method is scoped to `userId`, so another member's goal is
 * indistinguishable from a missing one. The Supabase adapter also runs under the member's own
 * session, so row-level policies enforce the same rule independently (SC-001).
 */
export interface GoalStore {
  list(userId: string): Promise<GoalRow[]>;
  /** One goal per metric: setting a metric that exists changes its target and keeps its pause. */
  upsert(userId: string, draft: GoalDraft): Promise<GoalRow>;
  setPaused(userId: string, id: string, paused: boolean): Promise<GoalRow | null>;
  /** Removes the goal only. Activities are never touched (AC-03). */
  remove(userId: string, id: string): Promise<boolean>;
  /** Records the announced milestone without announcing anything. */
  setMilestone(userId: string, id: string, week: string, level: MilestoneLevel): Promise<void>;
  /**
   * Records the milestone only if it is higher than the one recorded for the week, and says
   * whether this call did. Two saves racing each other cannot both announce it (AC-02).
   */
  claimMilestone(userId: string, id: string, week: string, level: MilestoneLevel): Promise<boolean>;
  /** The member's own activities, for progress. */
  listOwnActivities(userId: string): Promise<ActivityRow[]>;
}

export interface GoalDeps {
  store: GoalStore;
  now: () => Date;
}

export type SaveGoalResult =
  | { status: "saved"; goal: GoalProgress }
  | { status: "invalid"; errors: GoalFieldErrors }
  | { status: "unavailable" };

export type GoalChangeResult =
  { status: "done" } | { status: "not_found" } | { status: "unavailable" };

function toItem(row: GoalRow): GoalItem {
  return { id: row.id, metric: row.metric, target: Number(row.target), paused: row.paused };
}

async function progressFor(deps: GoalDeps, userId: string, rows: GoalRow[]): Promise<GoalsView> {
  const sessions = (await deps.store.listOwnActivities(userId)).map(toOwnActivityView);
  return buildGoalsView(rows.map(toItem), sessions, utcDate(deps.now()));
}

/**
 * Makes the current progress the new starting point of a goal that was just changed or resumed,
 * so its milestones are not announced retroactively. A failure here only means an earlier
 * milestone could be announced once later; it never blocks the change.
 */
async function settle(deps: GoalDeps, userId: string, row: GoalRow): Promise<GoalProgress | null> {
  try {
    const view = await progressFor(deps, userId, [row]);
    const goal = view.goals[0] ?? null;
    if (goal) {
      await deps.store.setMilestone(userId, row.id, view.weekStart, goal.level);
    }
    return goal;
  } catch {
    return null;
  }
}

/** FR-4.16: the member's goals with progress for the current Monday-Sunday week. */
export async function readGoals(deps: GoalDeps, member: SessionUser): Promise<GoalsView> {
  return progressFor(deps, member.id, await deps.store.list(member.id));
}

/** FR-4.15, FR-4.18: set a goal for a metric, or change the target of the one that exists. */
export async function saveGoal(
  deps: GoalDeps,
  member: SessionUser,
  input: unknown,
): Promise<SaveGoalResult> {
  const parsed = parseGoalInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    const row = await deps.store.upsert(member.id, parsed.value);
    const settled = await settle(deps, member.id, row);
    const goal = settled ?? (await progressFor(deps, member.id, [row])).goals[0];
    return goal ? { status: "saved", goal } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-4.18: pause a goal, or resume it. Activity data is not touched (AC-03). */
export async function pauseGoal(
  deps: GoalDeps,
  member: SessionUser,
  id: unknown,
  pausedInput: unknown,
): Promise<GoalChangeResult> {
  if (!isGoalId(id)) return { status: "not_found" };
  const paused = pausedInput === true || pausedInput === "yes" || pausedInput === "true";
  try {
    const row = await deps.store.setPaused(member.id, id, paused);
    if (!row) return { status: "not_found" };
    if (!paused) await settle(deps, member.id, row);
    return { status: "done" };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-4.18: remove a goal. Activity data is not touched (AC-03). */
export async function removeGoal(
  deps: GoalDeps,
  member: SessionUser,
  id: unknown,
): Promise<GoalChangeResult> {
  if (!isGoalId(id)) return { status: "not_found" };
  try {
    return (await deps.store.remove(member.id, id)) ? { status: "done" } : { status: "not_found" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-4.17: the recalculation step that runs after every activity change. It returns a reaction
 * only for a goal that has just reached 50%, 100%, or gone past its target, once per goal and
 * week. Paused goals never react, and a week that falls short produces nothing at all (FR-4.19).
 */
export function createGoalEffects(deps: GoalDeps): ActivityEffects {
  return {
    async afterChange(userId) {
      const rows = await deps.store.list(userId);
      if (rows.length === 0) return { newBadges: [], goalReactions: [] };
      const view = await progressFor(deps, userId, rows);
      const byId = new Map(rows.map((row) => [row.id, row]));
      const goalReactions: GoalReaction[] = [];
      for (const goal of view.goals) {
        const row = byId.get(goal.id);
        if (!row || goal.level === 0) continue;
        const recorded = { week: row.milestone_week, level: row.milestone_level };
        if (!isNewMilestone(recorded, view.weekStart, goal.level)) continue;
        if (await deps.store.claimMilestone(userId, goal.id, view.weekStart, goal.level)) {
          goalReactions.push({
            goalId: goal.id,
            metric: goal.metric,
            milestone: reactionFor(goal.level),
          });
        }
      }
      return { newBadges: [], goalReactions };
    },
  };
}
