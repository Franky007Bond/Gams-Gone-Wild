"use server";

import { revalidatePath } from "next/cache";
import type { DeleteAccountFormState, ExportFormState } from "@/domain/account";
import type { ProfileFormState } from "@/domain/profile";
import { submitAccountDeletion, submitDataExport } from "@/server/account/commands";
import { submitSettings } from "@/server/profile/commands";

export async function saveSettingsAction(
  _previous: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const state = await submitSettings(formData);
  // Name and avatar show in the feed and on the home screen, so every screen is refreshed.
  if (state.status === "saved") revalidatePath("/", "layout");
  return state;
}

// REQ-018. Neither action below takes an identifier from the browser: the server acts on the
// signed-in member only (SC-013). useActionState passes the previous state first; the export does
// not need it.
export async function exportDataAction(): Promise<ExportFormState> {
  return submitDataExport();
}

export async function deleteAccountAction(
  _previous: DeleteAccountFormState,
  formData: FormData,
): Promise<DeleteAccountFormState> {
  const state = await submitAccountDeletion(formData);
  if (state.status === "deleted") {
    // Group totals, the feed, and the home screen change when a member's data is deleted. Only
    // other screens are refreshed: this one belongs to a member who no longer exists.
    revalidatePath("/feed");
    revalidatePath("/");
  }
  return state;
}
