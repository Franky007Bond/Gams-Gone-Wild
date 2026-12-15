"use server";

import { redirect } from "next/navigation";
import { unsubscribeWithToken } from "@/server/recap/commands";

/**
 * FR-9.4, AC-03: the unsubscribe button. Needs no session; the token in the link is the proof.
 * Only the token is read from the form, and the result page address carries no token or member.
 */
export async function unsubscribeAction(formData: FormData): Promise<void> {
  const result = await unsubscribeWithToken(formData.get("t"));
  redirect(`/unsubscribe?result=${result.status === "unsubscribed" ? "done" : result.status}`);
}
