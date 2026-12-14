"use server";

import { revalidatePath } from "next/cache";
import type { InviteFormState, RemoveMemberFormState } from "@/domain/members";
import { submitInviteRegeneration, submitMemberRemoval } from "@/server/members/commands";

// useActionState passes the previous state first; this action does not need it, and a function
// with fewer parameters still fits the form's expected action type.
export async function regenerateInviteAction(): Promise<InviteFormState> {
  const state = await submitInviteRegeneration();
  if (state.status === "regenerated") revalidatePath("/organizer/members");
  return state;
}

// The id is bound by the page that renders the row. It is only a lookup key: the server checks the
// Organizer role before anything changes (SC-001, SC-018).
export async function removeMemberAction(
  id: string,
  _previous: RemoveMemberFormState,
  formData: FormData,
): Promise<RemoveMemberFormState> {
  const state = await submitMemberRemoval(id, formData);
  if (state.status === "removed") {
    // Totals, feed, and goals all change when a member's data is deleted.
    revalidatePath("/organizer/members");
    revalidatePath("/feed");
    revalidatePath("/");
  }
  return state;
}
