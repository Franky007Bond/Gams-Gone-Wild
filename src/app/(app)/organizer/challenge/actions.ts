"use server";

import { revalidatePath } from "next/cache";
import type { ChallengeFormState } from "@/domain/challenges";
import { submitChallenge, submitChallengeEnd } from "@/server/challenges/commands";

function refresh(): void {
  // Home shows the active challenge, so both screens are refreshed after a change.
  revalidatePath("/organizer/challenge");
  revalidatePath("/");
}

export async function startChallengeAction(
  _previous: ChallengeFormState,
  formData: FormData,
): Promise<ChallengeFormState> {
  const state = await submitChallenge(formData);
  if (state.status === "saved") refresh();
  return state;
}

export async function endChallengeAction(id: string): Promise<void> {
  // On failure nothing changes and the page shows the unchanged challenge; the Organizer can retry.
  if ((await submitChallengeEnd(id)).status === "done") refresh();
}
