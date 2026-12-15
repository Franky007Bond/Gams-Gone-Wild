"use server";

import { revalidatePath } from "next/cache";
import type { AstroLineFormState } from "@/domain/astro-lines";
import {
  submitAstroLineAdd,
  submitAstroLineRemoval,
  submitAstroLineSave,
} from "@/server/astro/commands";

// An edit shows on the Organizer screen and, through the signed-in layout, on every screen.
function refresh(state: AstroLineFormState): AstroLineFormState {
  if (state.status === "saved") {
    revalidatePath("/organizer/astro");
    revalidatePath("/", "layout");
  }
  return state;
}

// The id is bound by the page that renders the row. It is only a lookup key: the server checks the
// Organizer role before anything changes (SC-001, SC-016).
export async function addAstroLineAction(
  _previous: AstroLineFormState,
  formData: FormData,
): Promise<AstroLineFormState> {
  return refresh(await submitAstroLineAdd(formData));
}

export async function saveAstroLineAction(
  id: string,
  _previous: AstroLineFormState,
  formData: FormData,
): Promise<AstroLineFormState> {
  return refresh(await submitAstroLineSave(id, formData));
}

export async function removeAstroLineAction(id: string): Promise<AstroLineFormState> {
  return refresh(await submitAstroLineRemoval(id));
}
