"use server";

import { revalidatePath } from "next/cache";
import { submitGroupComparison } from "@/server/analysis/commands";

export async function groupComparisonAction(formData: FormData): Promise<void> {
  const result = await submitGroupComparison(formData);
  // On failure nothing changes and the page shows the unchanged setting; the member can retry.
  if (result.status === "saved") revalidatePath("/progress");
}
