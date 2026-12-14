"use server";

import { revalidatePath } from "next/cache";
import type { TrekDateFormState } from "@/domain/trek";
import { submitTrekDate } from "@/server/trek/commands";

// The date shows on the Organizer page and as the countdown on the home screen.
export async function saveTrekDateAction(
  _previous: TrekDateFormState,
  formData: FormData,
): Promise<TrekDateFormState> {
  const state = await submitTrekDate(formData);
  if (state.status === "saved") {
    revalidatePath("/organizer/trek");
    revalidatePath("/");
  }
  return state;
}
