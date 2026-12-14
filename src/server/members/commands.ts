// Application commands for Organizer member administration (REQ-005). Called by Server
// Components and Server Actions. Each one verifies the member first (SC-001), reads only the
// fields it names from the form (SC-002), and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type { InviteFormState, MemberAdminView, RemoveMemberFormState } from "@/domain/members";
import { requireMember } from "@/server/access/commands";
import {
  createMemberAdminStore,
  createMemberRemovalStore,
} from "@/server/adapters/supabase-members";
import { readMemberAdmin, regenerateInviteCode, removeMember, type MemberDeps } from "./service";

async function deps(): Promise<MemberDeps> {
  const store = await cookies();
  return {
    store: createMemberAdminStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    removal: createMemberRemovalStore(),
  };
}

/** For the Organizer page: the member list and invite code, or "forbidden" for a Member. */
export async function readMemberAdminView(): Promise<
  { status: "ok"; view: MemberAdminView } | { status: "forbidden" | "unavailable" }
> {
  const member = await requireMember();
  try {
    return await readMemberAdmin(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-1.5: replaces the invite code. */
export async function submitInviteRegeneration(): Promise<InviteFormState> {
  const member = await requireMember();
  try {
    const result = await regenerateInviteCode(await deps(), member);
    return { status: result.status === "done" ? "regenerated" : result.status };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-1.13, FR-1.14: removes one member. Reads only `confirmed` from the form. */
export async function submitMemberRemoval(
  id: string,
  formData: FormData,
): Promise<RemoveMemberFormState> {
  const member = await requireMember();
  try {
    const result = await removeMember(await deps(), member, {
      id,
      confirmed: formData.get("confirmed") === "yes",
    });
    return { status: result.status };
  } catch {
    return { status: "unavailable" };
  }
}
