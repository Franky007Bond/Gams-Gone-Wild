// Application rules for member self-service export and account deletion (REQ-018; FR-11.1-FR-11.3,
// FR-1.9; SC-001, SC-013). Depends only on the ports below, never on Supabase or Next.js types
// (DR-2, DR-5). Neither operation takes a member identifier: the member is the verified session
// user and nobody else (SC-013, AC-04).
import {
  buildMemberExport,
  exportFilename,
  serializeExport,
  type ExportActivitySource,
  type ExportFavoriteSource,
  type ExportGoalSource,
} from "@/domain/account";
import type { SessionUser } from "@/server/access/service";
import type { MemberRemovalStore } from "@/server/members/service";

/** Reads under the member's own session (row-level policies apply). Own rows only. */
export interface AccountStore {
  isOrganizer(userId: string): Promise<boolean>;
  listOwnActivities(userId: string): Promise<ExportActivitySource[]>;
  listOwnGoals(userId: string): Promise<ExportGoalSource[]>;
  listOwnFavorites(userId: string): Promise<ExportFavoriteSource[]>;
}

export interface AccountDeps {
  store: AccountStore;
  /** The server-only deletion of the Auth user (SC-004); the database removes the rest. */
  removal: MemberRemovalStore;
  /** Drops the session cookies of the deleted member's browser. */
  endSession: () => void | Promise<void>;
  now?: () => Date;
}

export type ExportResult =
  { status: "ready"; filename: string; json: string } | { status: "unavailable" };

export type DeleteAccountResult =
  | { status: "deleted" }
  | { status: "confirmation_required" }
  | { status: "organizer_blocked" }
  | { status: "unavailable" };

/**
 * FR-11.1: everything the member has logged, set as a goal, or saved as a favorite, as one JSON
 * file. Nothing is written. A failed read returns a friendly status and no partial file.
 */
export async function exportOwnData(deps: AccountDeps, member: SessionUser): Promise<ExportResult> {
  try {
    const [activities, goals, favorites] = await Promise.all([
      deps.store.listOwnActivities(member.id),
      deps.store.listOwnGoals(member.id),
      deps.store.listOwnFavorites(member.id),
    ]);
    const now = (deps.now ?? (() => new Date()))();
    return {
      status: "ready",
      filename: exportFilename(now),
      json: serializeExport(buildMemberExport({ activities, goals, favorites }, now)),
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-11.2, FR-11.3: deletes the signed-in member's account once confirmed. The Auth user goes,
 * which ends their sessions, and the database removes the profile, activities, goals, favorites,
 * and cheers, so group totals follow (SC-018 shares this path with Organizer removal).
 *
 * An Organizer cannot delete the account here: what that means for the group's administration is
 * not specified, so it fails closed, the same as removing an Organizer (AGENTS.md: do not resolve
 * silent items in code).
 */
export async function deleteOwnAccount(
  deps: AccountDeps,
  member: SessionUser,
  input: { confirmed: unknown },
): Promise<DeleteAccountResult> {
  try {
    // Anything other than an explicit true means the member has not confirmed (irreversible).
    if (input.confirmed !== true) return { status: "confirmation_required" };
    if (await deps.store.isOrganizer(member.id)) return { status: "organizer_blocked" };
    if (!(await deps.removal.deleteMember(member.id))) return { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
  // The account is gone either way; failing to clear the cookies must not report a failure, the
  // dead session is rejected on the next request.
  try {
    await deps.endSession();
  } catch {
    /* nothing more to do */
  }
  return { status: "deleted" };
}
