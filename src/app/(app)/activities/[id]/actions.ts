"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActivityFormState, DeleteFormState, ImportFormState } from "@/domain/activity";
import { submitActivityDelete, submitActivityEdit } from "@/server/activities/commands";

// The id is bound by the page that renders the form. It is only a lookup key: the server checks
// that the signed-in member owns that activity before anything changes (SC-001).
export async function editActivityAction(
  id: string,
  _previous: ImportFormState,
  formData: FormData,
): Promise<ActivityFormState> {
  const state = await submitActivityEdit(id, formData);
  if (state.status === "saved") {
    revalidatePath("/activities");
    revalidatePath(`/activities/${id}`);
    revalidatePath("/");
  }
  return state;
}

export async function deleteActivityAction(
  id: string,
  _previous: DeleteFormState,
  formData: FormData,
): Promise<DeleteFormState> {
  const state = await submitActivityDelete(id, formData);
  if (state.status === "deleted") {
    revalidatePath("/activities");
    revalidatePath("/");
    redirect("/activities");
  }
  return state;
}
