"use server";

import { revalidatePath } from "next/cache";
import type { MoodKey, MotivationResult, SuggestionFormState } from "@/domain/motivation";
import {
  requestOwnMotivation,
  submitFavorite,
  submitOwnSuggestion,
  submitVideoReport,
} from "@/server/motivation/commands";

function refreshFavorites(): void {
  // Saved items show on the motivation page and on the profile.
  revalidatePath("/motivation");
  revalidatePath("/profile");
}

// The browser's values are untyped at runtime; the server rechecks every one (SC-002).
export async function requestMotivationAction(input: {
  mood: MoodKey | null;
  recent: string[];
}): Promise<MotivationResult> {
  return requestOwnMotivation({ mood: input?.mood, recent: input?.recent });
}

export async function favoriteAction(itemId: string, saved: boolean): Promise<{ status: string }> {
  const result = await submitFavorite(itemId, saved === true);
  if (result.status === "saved" || result.status === "removed") refreshFavorites();
  return { status: result.status };
}

export async function removeFavoriteAction(itemId: string): Promise<void> {
  if ((await submitFavorite(itemId, false)).status === "removed") refreshFavorites();
}

export async function reportVideoAction(itemId: string): Promise<{ status: string }> {
  return { status: (await submitVideoReport(itemId)).status };
}

export async function suggestAction(
  _previous: SuggestionFormState,
  formData: FormData,
): Promise<SuggestionFormState> {
  return submitOwnSuggestion(formData);
}
