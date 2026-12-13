"use server";

import { revalidatePath } from "next/cache";
import type { ProfileFormState } from "@/domain/profile";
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
