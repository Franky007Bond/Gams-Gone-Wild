"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ProfileFormState } from "@/domain/profile";
import { submitSetup } from "@/server/profile/commands";

export async function setupAction(
  _previous: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const state = await submitSetup(formData);
  if (state.status !== "saved") return state;
  // The shell (name, avatar) and the home screen change once a profile exists.
  revalidatePath("/", "layout");
  // Fixed target only. The optional steps come next; each one can be skipped (FR-1.10).
  redirect("/setup/next");
}
