"use server";

import { revalidatePath } from "next/cache";
import type { ResourceFormState } from "@/domain/resources";
import {
  submitResourceAdd,
  submitResourceChecked,
  submitResourceRejection,
  submitResourceRemoval,
  submitResourceSave,
} from "@/server/resources/commands";

// A change to live content shows on the Organizer screen and in the member library.
function refresh(state: ResourceFormState): ResourceFormState {
  if (state.status === "saved") {
    revalidatePath("/organizer/resources");
    revalidatePath("/resources");
  }
  return state;
}

// The id is bound by the page that renders the row. It is only a lookup key: the server checks the
// Organizer role before anything changes (SC-001, SC-016).
export async function addResourceAction(
  _previous: ResourceFormState,
  formData: FormData,
): Promise<ResourceFormState> {
  return refresh(await submitResourceAdd(formData));
}

export async function saveResourceAction(
  id: string,
  _previous: ResourceFormState,
  formData: FormData,
): Promise<ResourceFormState> {
  return refresh(await submitResourceSave(id, formData));
}

export async function rejectResourceAction(id: string): Promise<ResourceFormState> {
  return refresh(await submitResourceRejection(id));
}

export async function removeResourceAction(id: string): Promise<ResourceFormState> {
  return refresh(await submitResourceRemoval(id));
}

export async function checkResourceAction(id: string): Promise<ResourceFormState> {
  return refresh(await submitResourceChecked(id));
}
