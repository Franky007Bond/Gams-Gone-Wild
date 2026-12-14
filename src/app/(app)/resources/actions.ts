"use server";

import type { ResourceCategory, ResourceFormState, ResourceView } from "@/domain/resources";
import {
  countResourceOpened,
  readOwnResourceLibrary,
  submitOwnResourceSuggestion,
  submitResourceReport,
} from "@/server/resources/commands";

// The browser's values are untyped at runtime; the server rechecks every one (SC-002).
export async function searchResourcesAction(input: {
  query: string;
  category: ResourceCategory | null;
}): Promise<{ status: "ok"; resources: ResourceView[] } | { status: "invalid" | "unavailable" }> {
  const result = await readOwnResourceLibrary({ query: input?.query, category: input?.category });
  return result.status === "ok" ? { status: "ok", resources: result.resources } : result;
}

export async function reportResourceAction(resourceId: string): Promise<{ status: string }> {
  return { status: (await submitResourceReport(resourceId)).status };
}

export async function openedResourceAction(): Promise<void> {
  await countResourceOpened();
}

export async function suggestResourceAction(
  _previous: ResourceFormState,
  formData: FormData,
): Promise<ResourceFormState> {
  return submitOwnResourceSuggestion(formData);
}
