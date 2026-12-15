// Application rules for Organizer member administration (REQ-005; FR-1.5, FR-1.6, FR-1.13,
// FR-1.14; SC-001, SC-004, SC-018). Depends only on the ports below, never on Supabase or Next.js
// types (DR-2, DR-5). The Organizer role is checked here on every call, and again by the database
// policies for the invite code (SC-001). A refusal changes nothing (AC-04).
import {
  generateInviteCode,
  isMemberId,
  isRemovable,
  type MemberAdminView,
  type MemberItem,
} from "@/domain/members";
import type { SessionUser } from "@/server/access/service";

/** Reads and the invite-code write, under the member's own session (row-level policies apply). */
export interface MemberAdminStore {
  isOrganizer(userId: string): Promise<boolean>;
  /** The current code and when it was set. Readable by Organizers only. */
  getInvite(): Promise<{ code: string; updatedAt: string }>;
  /** Replaces the code. Throws DeniedError when the database refuses the caller. */
  setInviteCode(code: string): Promise<void>;
  /** Every member with their role flag, oldest first. Display data only. */
  listMembers(): Promise<Omit<MemberItem, "isYou">[]>;
}

/** The server-only removal (SC-004, SC-018). Uses the service-role client. */
export interface MemberRemovalStore {
  /**
   * Deletes the Auth user. The database then deletes the profile, activities, goals, favorites,
   * cheers, and every other row that references it, in one transaction, keeps group badges, and
   * clears the attribution on approved suggestions. Says whether a user was deleted.
   */
  deleteMember(userId: string): Promise<boolean>;
}

export interface MemberDeps {
  store: MemberAdminStore;
  removal: MemberRemovalStore;
  generateCode?: () => string;
}

export type ReadMembersResult =
  { status: "ok"; view: MemberAdminView } | { status: "forbidden" } | { status: "unavailable" };

export type RegenerateResult =
  { status: "done"; inviteCode: string } | { status: "forbidden" } | { status: "unavailable" };

export type RemoveMemberResult =
  | { status: "removed" }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "not_removable" }
  | { status: "confirmation_required" }
  | { status: "unavailable" };

/** Thrown by an adapter when the database refuses a write for lack of permission. */
export class DeniedError extends Error {
  constructor() {
    super("denied");
    this.name = "DeniedError";
  }
}

function isDenied(error: unknown): boolean {
  return error instanceof Error && error.name === "DeniedError";
}

/** The Organizer-only member list and the current invite code. */
export async function readMemberAdmin(
  deps: MemberDeps,
  member: SessionUser,
): Promise<ReadMembersResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const [invite, rows] = await Promise.all([deps.store.getInvite(), deps.store.listMembers()]);
    return {
      status: "ok",
      view: {
        inviteCode: invite.code,
        inviteCodeUpdatedAt: invite.updatedAt,
        // Copied field by field, never spread: a column an adapter returns later cannot reach the
        // browser through this view (SC-003, SC-011).
        members: rows.map((row) => ({
          id: row.id,
          displayName: row.displayName,
          avatar: { kind: row.avatar.kind, value: row.avatar.value },
          joinedAt: row.joinedAt,
          isOrganizer: row.isOrganizer,
          isYou: row.id === member.id,
        })),
      },
    };
  } catch (error) {
    return isDenied(error) ? { status: "forbidden" } : { status: "unavailable" };
  }
}

/**
 * FR-1.5, FR-1.6: replaces the invite code. Future joins need the new code; nothing about
 * registered members is touched, so they stay signed in and keep their accounts.
 */
export async function regenerateInviteCode(
  deps: MemberDeps,
  member: SessionUser,
): Promise<RegenerateResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const code = (deps.generateCode ?? generateInviteCode)();
    await deps.store.setInviteCode(code);
    return { status: "done", inviteCode: code };
  } catch (error) {
    return isDenied(error) ? { status: "forbidden" } : { status: "unavailable" };
  }
}

/**
 * FR-1.13, FR-1.14, SC-018: removes a member as one server-side operation, only once confirmed.
 * Authorization comes first, so a caller who is not an Organizer learns nothing about who exists.
 * No notification is sent (FR-1.14).
 */
export async function removeMember(
  deps: MemberDeps,
  member: SessionUser,
  input: { id: unknown; confirmed: unknown },
): Promise<RemoveMemberResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    if (!isMemberId(input.id)) return { status: "not_found" };
    // Anything other than an explicit true means the Organizer has not confirmed.
    if (input.confirmed !== true) return { status: "confirmation_required" };

    const target = (await deps.store.listMembers()).find((row) => row.id === input.id);
    if (!target) return { status: "not_found" };
    if (!isRemovable({ isOrganizer: target.isOrganizer, isYou: target.id === member.id })) {
      return { status: "not_removable" };
    }
    return (await deps.removal.deleteMember(target.id))
      ? { status: "removed" }
      : { status: "not_found" };
  } catch (error) {
    return isDenied(error) ? { status: "forbidden" } : { status: "unavailable" };
  }
}
