"use server";

import { revalidatePath } from "next/cache";
import type { MotivationAdminFormState } from "@/domain/motivation-admin";
import {
  submitSuggestionRejection,
  submitSuggestionSave,
  submitVideoChecked,
  submitVideoRemoval,
} from "@/server/organizer/commands";

// A change to live content shows on the Organizer screens and in the member motivation page.
function refresh(state: MotivationAdminFormState): MotivationAdminFormState {
  if (state.status === "saved") {
    revalidatePath("/organizer");
    revalidatePath("/organizer/suggestions");
    revalidatePath("/motivation");
  }
  return state;
}

// The id is bound by the page that renders the row. It is only a lookup key: the server checks the
// Organizer role before anything changes (SC-001, SC-016).
export async function saveSuggestionAction(
  id: string,
  _previous: MotivationAdminFormState,
  formData: FormData,
): Promise<MotivationAdminFormState> {
  return refresh(await submitSuggestionSave(id, formData));
}

export async function rejectSuggestionAction(id: string): Promise<MotivationAdminFormState> {
  return refresh(await submitSuggestionRejection(id));
}

export async function removeVideoAction(id: string): Promise<MotivationAdminFormState> {
  return refresh(await submitVideoRemoval(id));
}

export async function checkVideoAction(id: string): Promise<MotivationAdminFormState> {
  return refresh(await submitVideoChecked(id));
}
