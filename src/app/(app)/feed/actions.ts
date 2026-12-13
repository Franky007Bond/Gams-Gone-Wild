"use server";

import { revalidatePath } from "next/cache";
import { submitCheer, submitCheerRemove } from "@/server/feed/commands";

function refresh(): void {
  // The home screen lists recent entries, so both screens are refreshed after a change.
  revalidatePath("/feed");
  revalidatePath("/");
}

export async function cheerAction(activityId: string, formData: FormData): Promise<void> {
  // On failure nothing changes and the page shows the unchanged feed; the member can retry.
  const result = await submitCheer(activityId, formData);
  if (result.status === "saved") refresh();
}

export async function removeCheerAction(activityId: string): Promise<void> {
  if ((await submitCheerRemove(activityId)).status === "removed") refresh();
}
