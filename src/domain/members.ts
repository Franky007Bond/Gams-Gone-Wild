// Organizer member administration rules (REQ-005; FR-1.5, FR-1.6, FR-1.13-FR-1.15; SC-018).
// Pure functions and types with no React, Next.js, or vendor imports (DR-2, DR-5).
import { randomBytes } from "node:crypto";
import { isActivityId } from "./activity";

/** Same shape as the code the schema creates for a new group: 12 lower-case hex characters. */
export const INVITE_CODE_LENGTH = 12;

/** A fresh, unguessable invite code (FR-1.5). */
export function generateInviteCode(random: (size: number) => Uint8Array = randomBytes): string {
  return Buffer.from(random(INVITE_CODE_LENGTH / 2))
    .toString("hex")
    .slice(0, INVITE_CODE_LENGTH);
}

/** Member ids are Auth user ids (UUIDs); anything else cannot name a member. */
export const isMemberId = isActivityId;

/** One row of the Organizer member list. No email, no activity data: the minimum to identify. */
export interface MemberItem {
  id: string;
  displayName: string;
  avatar: { kind: "emoji" | "astro_pose"; value: string };
  joinedAt: string;
  isOrganizer: boolean;
  isYou: boolean;
}

export interface MemberAdminView {
  inviteCode: string;
  inviteCodeUpdatedAt: string;
  members: MemberItem[];
}

export type RemoveMemberFormState =
  | { status: "idle" }
  | { status: "removed" }
  | { status: "forbidden" | "not_found" | "not_removable" | "confirmation_required" }
  | { status: "unavailable" };

export type InviteFormState =
  { status: "idle" } | { status: "regenerated" | "forbidden" | "unavailable" };

/**
 * Organizers (including the signed-in one) are not removable here. The specification does not say
 * what removing an Organizer means for the group's administration, so this fails closed until a
 * decision is made (AGENTS.md: do not resolve silent items in code).
 */
export function isRemovable(member: Pick<MemberItem, "isOrganizer" | "isYou">): boolean {
  return !member.isOrganizer && !member.isYou;
}
