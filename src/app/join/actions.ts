"use server";

import type { AccessFormState } from "@/domain/access";
import { submitJoin } from "@/server/access/commands";

export async function joinAction(
  _previous: AccessFormState,
  formData: FormData,
): Promise<AccessFormState> {
  return submitJoin(formData);
}
