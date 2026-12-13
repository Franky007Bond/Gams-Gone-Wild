"use server";

import type { AccessFormState } from "@/domain/access";
import { submitNewLink } from "@/server/access/commands";

export async function newLinkAction(
  _previous: AccessFormState,
  formData: FormData,
): Promise<AccessFormState> {
  return submitNewLink(formData);
}
