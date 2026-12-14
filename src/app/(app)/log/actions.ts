"use server";

import { revalidatePath } from "next/cache";
import type { ActivityFormState, ImportFormState } from "@/domain/activity";
import { submitImportedActivity, submitNewActivity } from "@/server/activities/commands";
import { reportBrowserEvent } from "@/server/analytics/commands";

function refreshAfterSave() {
  revalidatePath("/activities");
  // Home shows this week's goal progress (REQ-011).
  revalidatePath("/");
}

export async function logActivityAction(
  _previous: ImportFormState,
  formData: FormData,
): Promise<ActivityFormState> {
  const state = await submitNewActivity(formData);
  if (state.status === "saved") refreshAfterSave();
  return state;
}

/**
 * FR-13.1: the browser reports that a file could not be read. Counts `import_error` and nothing
 * else: no file name, type, size, or reason leaves the device (SC-005, SC-006).
 */
export async function reportImportErrorAction(): Promise<void> {
  await reportBrowserEvent({ event: "import_error" });
}

/** Saves the reviewed import summary (REQ-009). A separate action so only it can mark imports. */
export async function saveImportedActivityAction(
  _previous: ImportFormState,
  formData: FormData,
): Promise<ImportFormState> {
  const state = await submitImportedActivity(formData);
  if (state.status === "saved") refreshAfterSave();
  return state;
}
