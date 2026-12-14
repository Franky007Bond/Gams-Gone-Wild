// Application rules for the Organizer console (REQ-016; FR-10.1 to FR-10.3, FR-10.6, FR-10.7,
// FR-13.3, FR-13.7; SC-001, SC-003, SC-016, SC-019). Depends only on the port below, never on
// Supabase or Next.js types (DR-2, DR-5). The member id always comes from the verified session.
//
// Every function checks the Organizer role first, on every call, and returns "forbidden" without
// reading or changing anything for anyone else. The database policies and the group health
// function refuse the same requests independently (SC-001, SC-016).
import {
  healthWindow,
  toGroupHealthView,
  type ContentCounts,
  type GroupHealthView,
  type HealthFigures,
} from "@/domain/health";
import { isMotivationItemId, parseSuggestion, type SuggestionInput } from "@/domain/motivation";
import {
  toMotivationAdminView,
  type MotivationAdminFormState,
  type MotivationAdminOverview,
  type MotivationAdminRow,
} from "@/domain/motivation-admin";
import type { SessionUser } from "@/server/access/service";

/** What waits for an Organizer, by kind. Counts only. */
export interface ContentQueueCounts {
  pendingMotivation: number;
  pendingResources: number;
  flaggedVideos: number;
  flaggedLinks: number;
}

/** Organizer persistence, under the Organizer's own session (row-level policies apply). */
export interface OrganizerStore {
  isOrganizer(userId: string): Promise<boolean>;
  /** Pending video and quote suggestions, oldest first. */
  listPendingMotivation(): Promise<MotivationAdminRow[]>;
  /** Approved videos with an open flag, oldest first. */
  listFlaggedVideos(): Promise<MotivationAdminRow[]>;
  /**
   * Replaces the editable fields. With `approvedBy`, only a pending item changes and it goes live
   * in the same write; without it, only an approved item changes. Says whether a row changed.
   */
  updateMotivation(id: string, entry: SuggestionInput, approvedBy?: string): Promise<boolean>;
  /** Marks a pending suggestion rejected, reviewed by the Organizer. Says whether a row changed. */
  rejectMotivation(id: string, reviewerId: string): Promise<boolean>;
  /** Deletes the item and, with it, its flags and favorites. Says whether a row was deleted. */
  removeMotivation(id: string): Promise<boolean>;
  /** Closes every open flag on the item. */
  resolveMotivationFlags(id: string): Promise<void>;
  contentQueueCounts(): Promise<ContentQueueCounts>;
  /** The whole-group figures. Exact counts: the service buckets what a browser may see. */
  healthFigures(window: ReturnType<typeof healthWindow>): Promise<HealthFigures>;
}

export interface OrganizerDeps {
  store: OrganizerStore;
  now: () => Date;
}

// ---------------------------------------------------------------------------------------------
// Overview and approval queue (FR-10.1 to FR-10.3)
// ---------------------------------------------------------------------------------------------

export type OrganizerReadResult<T> =
  { status: "ok"; view: T } | { status: "forbidden" } | { status: "unavailable" };

/** The numbers on the Organizer home. Counts only. */
export async function readOrganizerHome(
  deps: OrganizerDeps,
  member: SessionUser,
): Promise<OrganizerReadResult<ContentQueueCounts>> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    return { status: "ok", view: await deps.store.contentQueueCounts() };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.1, FR-10.3: pending video and quote suggestions and the videos members reported. */
export async function readSuggestionQueue(
  deps: OrganizerDeps,
  member: SessionUser,
): Promise<OrganizerReadResult<MotivationAdminOverview>> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const [pending, flagged] = await Promise.all([
      deps.store.listPendingMotivation(),
      deps.store.listFlaggedVideos(),
    ]);
    return {
      status: "ok",
      view: {
        pending: pending.map((row) => toMotivationAdminView(row, false)),
        flagged: flagged.map((row) => toMotivationAdminView(row, true)),
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

type ChangeResult =
  { status: "done" } | Exclude<MotivationAdminFormState, { status: "idle" | "saved" }>;

/** Runs an Organizer-only change after the role check; a refusal changes nothing. */
async function asOrganizer(
  deps: OrganizerDeps,
  member: SessionUser,
  change: () => Promise<ChangeResult>,
): Promise<MotivationAdminFormState> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const result = await change();
    return result.status === "done" ? { status: "saved" } : result;
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-10.2: an Organizer edits a suggestion or a live item. With `approve`, the edited suggestion
 * goes live in the same write, attributed to the Organizer as reviewer. The role is checked before
 * the fields are read, so a Member learns nothing about what would have been valid.
 */
export async function saveSuggestion(
  deps: OrganizerDeps,
  member: SessionUser,
  input: {
    id: unknown;
    approve: boolean;
    kind: unknown;
    body: unknown;
    attribution: unknown;
    videoUrl: unknown;
  },
): Promise<MotivationAdminFormState> {
  return asOrganizer(deps, member, async () => {
    if (!isMotivationItemId(input.id)) return { status: "not_found" };
    const parsed = parseSuggestion(input);
    if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
    const changed = await deps.store.updateMotivation(
      input.id,
      parsed.value,
      input.approve ? member.id : undefined,
    );
    return changed ? { status: "done" } : { status: "not_found" };
  });
}

/** FR-10.2: an Organizer rejects a pending suggestion. It never goes live. */
export async function rejectSuggestion(
  deps: OrganizerDeps,
  member: SessionUser,
  id: unknown,
): Promise<MotivationAdminFormState> {
  return asOrganizer(deps, member, async () => {
    if (!isMotivationItemId(id)) return { status: "not_found" };
    return (await deps.store.rejectMotivation(id, member.id))
      ? { status: "done" }
      : { status: "not_found" };
  });
}

/** FR-10.3: an Organizer takes a reported video out of the app. */
export async function removeVideo(
  deps: OrganizerDeps,
  member: SessionUser,
  id: unknown,
): Promise<MotivationAdminFormState> {
  return asOrganizer(deps, member, async () => {
    if (!isMotivationItemId(id)) return { status: "not_found" };
    return (await deps.store.removeMotivation(id)) ? { status: "done" } : { status: "not_found" };
  });
}

/** FR-10.3: an Organizer has looked at the video and clears its reports. */
export async function markVideoChecked(
  deps: OrganizerDeps,
  member: SessionUser,
  id: unknown,
): Promise<MotivationAdminFormState> {
  return asOrganizer(deps, member, async () => {
    if (!isMotivationItemId(id)) return { status: "not_found" };
    await deps.store.resolveMotivationFlags(id);
    return { status: "done" };
  });
}

// ---------------------------------------------------------------------------------------------
// Group health (FR-10.6, FR-10.7, FR-13.3, FR-13.7, SC-019)
// ---------------------------------------------------------------------------------------------

/**
 * The anonymous group overview. The exact inactive count is turned into "fewer than 3" here, on
 * the server, before the view exists; the figures that carry it are never returned (SC-019).
 */
export async function readGroupHealth(
  deps: OrganizerDeps,
  member: SessionUser,
): Promise<OrganizerReadResult<GroupHealthView>> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const today = deps.now().toISOString().slice(0, 10);
    const [figures, counts] = await Promise.all([
      deps.store.healthFigures(healthWindow(today)),
      deps.store.contentQueueCounts(),
    ]);
    const content: ContentCounts = {
      pending: counts.pendingMotivation + counts.pendingResources,
      flagged: counts.flaggedVideos + counts.flaggedLinks,
    };
    return { status: "ok", view: toGroupHealthView(figures, content) };
  } catch {
    return { status: "unavailable" };
  }
}
