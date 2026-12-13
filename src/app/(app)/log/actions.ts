"use server";

import { revalidatePath } from "next/cache";
import type { ActivityFormState } from "@/domain/activity";
import { submitNewActivity } from "@/server/activities/commands";

export async function logActivityAction(
  _previous: ActivityFormState,
  formData: FormData,
): Promise<ActivityFormState> {
  const state = await submitNewActivity(formData);
  if (state.status === "saved") {
    revalidatePath("/activities");
    // Home shows this week's goal progress (REQ-011).
    revalidatePath("/");
  }
  return state;
}
