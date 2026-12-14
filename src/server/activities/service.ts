// Application rules for member-owned activities (REQ-007; FR-2.2-FR-2.18; SC-001, SC-002).
// Depends only on the ports below, never on Supabase or Next.js types (DR-2, DR-5). The member
// id always comes from the verified session; nothing in the input can change who owns what.
import {
  isActivityId,
  parseActivityInput,
  utcDate,
  type ActivityDraft,
  type ActivityFieldErrors,
  type NewBadge,
} from "@/domain/activity";
import { isPossibleDuplicate } from "@/domain/duplicates";
import type { GoalReaction } from "@/domain/goals";
import { toOwnActivityView } from "@/domain/mappers";
import type { ActivityRow } from "@/domain/records";
import type { OwnActivityView } from "@/domain/views";
import type { SessionUser } from "@/server/access/service";

/**
 * Persistence for activities. Every method is scoped to `userId`, so another member's activity
 * is indistinguishable from a missing one (FR-2.13). The Supabase adapter also runs under the
 * member's own session, so row-level policies enforce the same rule independently (SC-001).
 */
export interface ActivityStore {
  insert(
    userId: string,
    draft: ActivityDraft,
    options: { imported: boolean },
  ): Promise<ActivityRow>;
  /** Changes the member-editable fields only; the imported marker is kept (FR-2.15). */
  update(userId: string, id: string, draft: ActivityDraft): Promise<ActivityRow | null>;
  remove(userId: string, id: string): Promise<boolean>;
  get(userId: string, id: string): Promise<ActivityRow | null>;
  /** Newest first. */
  listOwn(userId: string): Promise<ActivityRow[]>;
}

export interface ActivityChange {
  kind: "created" | "updated" | "deleted";
  activityId: string;
}

/**
 * The recalculation step that runs after every change and before the result returns (FR-2.18,
 * FR-5.1, ARCHITECTURE: Persistence and derived data). Analysis, goals, totals, and feed state
 * are derived on read, so they are current as soon as the change is stored. Badges are durable
 * awards and are written here; the badge engine (REQ-012) is wired in by the commands; the default below is for tests.
 */
export interface ActivityEffects {
  afterChange(
    userId: string,
    change: ActivityChange,
  ): Promise<{ newBadges: NewBadge[]; goalReactions?: GoalReaction[] }>;
}

/** Does nothing; for tests and for callers with no recalculation to run. */
export const noEffects: ActivityEffects = {
  afterChange: async () => ({ newBadges: [] }),
};

/**
 * Runs several recalculation steps (goal reactions, badges) and merges what they return. One step
 * failing never hides what the others produced or the change that is already stored.
 */
export function combineEffects(...steps: ActivityEffects[]): ActivityEffects {
  return {
    async afterChange(userId, change) {
      const merged = { newBadges: [] as NewBadge[], goalReactions: [] as GoalReaction[] };
      for (const step of steps) {
        try {
          const result = await step.afterChange(userId, change);
          merged.newBadges.push(...result.newBadges);
          merged.goalReactions.push(...(result.goalReactions ?? []));
        } catch {
          // Derived views are computed on read; the next change recalculates.
        }
      }
      return merged;
    },
  };
}

export interface ActivityDeps {
  store: ActivityStore;
  effects: ActivityEffects;
  now: () => Date;
}

export type SaveResult =
  | {
      status: "saved";
      activity: OwnActivityView;
      newBadges: NewBadge[];
      goalReactions: GoalReaction[];
    }
  | { status: "invalid"; errors: ActivityFieldErrors }
  | { status: "not_found" }
  | { status: "unavailable" };

export type DeleteResult =
  | { status: "deleted" }
  | { status: "confirmation_required" }
  | { status: "not_found" }
  | { status: "unavailable" };

/** Runs the recalculation. A failure here must not hide a change that is already stored. */
async function recalculate(
  deps: ActivityDeps,
  userId: string,
  change: ActivityChange,
): Promise<{ newBadges: NewBadge[]; goalReactions: GoalReaction[] }> {
  try {
    const result = await deps.effects.afterChange(userId, change);
    return { newBadges: result.newBadges, goalReactions: result.goalReactions ?? [] };
  } catch {
    // The activity is saved and derived views are computed on read. Badge awards are state-based
    // and insert-only (REQ-012), so a failed award is not rolled back into the save: the next
    // evaluation awards whatever is still missing, and nothing is duplicated.
    return { newBadges: [], goalReactions: [] };
  }
}

/** Validates, stores, and recalculates one new activity. The imported marker is the caller's. */
async function saveNewActivity(
  deps: ActivityDeps,
  member: SessionUser,
  input: unknown,
  options: { imported: boolean; confirmedDuplicate: boolean },
): Promise<SaveResult | { status: "possible_duplicate" }> {
  const parsed = parseActivityInput(input, utcDate(deps.now()));
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    // Only the member's own activities are compared (FR-3.10), so the warning can neither reveal
    // nor depend on anyone else's data. A confirmed save skips the check (the warning was seen).
    if (options.imported && !options.confirmedDuplicate) {
      const own = (await deps.store.listOwn(member.id)).map(toOwnActivityView);
      if (isPossibleDuplicate(parsed.value, own)) return { status: "possible_duplicate" };
    }
    const row = await deps.store.insert(member.id, parsed.value, { imported: options.imported });
    const effects = await recalculate(deps, member.id, { kind: "created", activityId: row.id });
    return { status: "saved", activity: toOwnActivityView(row), ...effects };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-2.2-FR-2.9, FR-2.16, FR-2.17: log a new manual activity for the signed-in member. */
export async function createActivity(
  deps: ActivityDeps,
  member: SessionUser,
  input: unknown,
): Promise<SaveResult> {
  // A manual save never runs the duplicate check (FR-3.10 is about imports), so the
  // possible_duplicate result cannot occur here.
  return (await saveNewActivity(deps, member, input, {
    imported: false,
    confirmedDuplicate: true,
  })) as SaveResult;
}

export type ImportSaveResult = SaveResult | { status: "possible_duplicate" };

/**
 * FR-3.5, FR-3.6, FR-3.10, FR-3.11, FR-2.14: save the reviewed import summary as an imported
 * activity. The input is the same untrusted, edited summary plus effort and notes as a manual
 * entry (SC-005); the imported marker is set here and never read from the input. Unless the
 * member has confirmed, a matching activity of their own returns `possible_duplicate` and nothing
 * is stored.
 */
export async function createImportedActivity(
  deps: ActivityDeps,
  member: SessionUser,
  input: unknown,
  confirmedDuplicate: boolean,
): Promise<ImportSaveResult> {
  return saveNewActivity(deps, member, input, { imported: true, confirmedDuplicate });
}

/** FR-2.10, FR-2.13, FR-2.15, FR-2.18: edit the member's own activity (imported ones too). */
export async function updateActivity(
  deps: ActivityDeps,
  member: SessionUser,
  id: unknown,
  input: unknown,
): Promise<SaveResult> {
  if (!isActivityId(id)) return { status: "not_found" };
  const parsed = parseActivityInput(input, utcDate(deps.now()));
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    const row = await deps.store.update(member.id, id, parsed.value);
    if (!row) return { status: "not_found" };
    const effects = await recalculate(deps, member.id, { kind: "updated", activityId: row.id });
    return { status: "saved", activity: toOwnActivityView(row), ...effects };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-2.11, FR-2.12, FR-2.13, FR-2.18: delete the member's own activity, only once confirmed. */
export async function deleteActivity(
  deps: ActivityDeps,
  member: SessionUser,
  input: { id: unknown; confirmed: unknown },
): Promise<DeleteResult> {
  if (!isActivityId(input.id)) return { status: "not_found" };
  // Anything other than an explicit true means the member has not confirmed (AC-05).
  if (input.confirmed !== true) return { status: "confirmation_required" };
  try {
    const removed = await deps.store.remove(member.id, input.id);
    if (!removed) return { status: "not_found" };
    await recalculate(deps, member.id, { kind: "deleted", activityId: input.id });
    return { status: "deleted" };
  } catch {
    return { status: "unavailable" };
  }
}

/** One of the member's own activities, or null when it does not exist or is not theirs. */
export async function getOwnActivity(
  deps: ActivityDeps,
  member: SessionUser,
  id: unknown,
): Promise<OwnActivityView | null> {
  if (!isActivityId(id)) return null;
  const row = await deps.store.get(member.id, id);
  return row ? toOwnActivityView(row) : null;
}

/** The member's own activities, newest first. */
export async function listOwnActivities(
  deps: ActivityDeps,
  member: SessionUser,
): Promise<OwnActivityView[]> {
  return (await deps.store.listOwn(member.id)).map(toOwnActivityView);
}
