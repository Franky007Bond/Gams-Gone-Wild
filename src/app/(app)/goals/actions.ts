"use server";

import { revalidatePath } from "next/cache";
import type { GoalFormState } from "@/domain/goals";
import { submitGoal, submitGoalPause, submitGoalRemove } from "@/server/goals/commands";

function refresh(): void {
  // Home shows the goal cards, so both screens are refreshed after a change.
  revalidatePath("/goals");
  revalidatePath("/");
}

export async function saveGoalAction(
  _previous: GoalFormState,
  formData: FormData,
): Promise<GoalFormState> {
  const state = await submitGoal(formData);
  if (state.status === "saved") refresh();
  return state;
}

export async function pauseGoalAction(id: string, formData: FormData): Promise<void> {
  // On failure nothing changes and the page shows the unchanged goal; the member can retry.
  if ((await submitGoalPause(id, formData)).status === "done") refresh();
}

export async function removeGoalAction(id: string): Promise<void> {
  if ((await submitGoalRemove(id)).status === "done") refresh();
}
