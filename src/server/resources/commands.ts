// Application commands for resources (OD-003). Called by Server Components and Server Actions.
// Each one verifies the member first (SC-001), reads only the fields it names (SC-002), and
// returns view models, never rows (SC-003). Writes to live content are Organizer-only: the service
// checks the role on every call and the database policies refuse the same writes (SC-016).
import { cookies } from "next/headers";
import type { ResourceAdminOverview, ResourceFormState } from "@/domain/resources";
import { requireMember } from "@/server/access/commands";
import { createResourceStores } from "@/server/adapters/supabase-resources";
import { recordEvent } from "@/server/analytics/events";
import {
  addResource,
  markResourceChecked,
  readResourceAdmin,
  readResourceLibrary,
  rejectResource,
  removeResource,
  reportResource,
  saveResource,
  submitResourceSuggestion,
  type ReportResourceResult,
  type ResourceDeps,
  type ResourceLibraryResult,
} from "./service";

async function deps(): Promise<ResourceDeps> {
  const store = await cookies();
  return createResourceStores({
    getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
    set: (name, value, options) => store.set(name, value, options),
  });
}

/** The library and its search (FR-8.1-FR-8.3). Reads only `query` and `category`. */
export async function readOwnResourceLibrary(input: {
  query?: unknown;
  category?: unknown;
}): Promise<ResourceLibraryResult> {
  const member = await requireMember();
  try {
    return await readResourceLibrary(await deps(), member, input);
  } catch {
    return { status: "unavailable" };
  }
}

/** The suggestion form (FR-8.4). Reads only `category`, `title`, `url`, and `note`. */
export async function submitOwnResourceSuggestion(formData: FormData): Promise<ResourceFormState> {
  const member = await requireMember();
  try {
    return await submitResourceSuggestion(await deps(), member, {
      category: formData.get("category"),
      title: formData.get("title"),
      url: formData.get("url"),
      note: formData.get("note"),
    });
  } catch {
    return { status: "unavailable" };
  }
}

/** "Report broken link" (FR-8.6): flags the resource for Organizers with one action. */
export async function submitResourceReport(resourceId: string): Promise<ReportResourceResult> {
  const member = await requireMember();
  try {
    return await reportResource(await deps(), member, resourceId);
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * A member opened a resource link. Counts one `resource_opened` and nothing else: no member, no
 * resource, no address (SC-006). Never throws.
 */
export async function countResourceOpened(): Promise<void> {
  await requireMember();
  await recordEvent("resource_opened");
}

/** For the Organizer page: suggestions, flagged links, and the library; "forbidden" for a Member. */
export async function readResourceAdminView(): Promise<
  { status: "ok"; overview: ResourceAdminOverview } | { status: "forbidden" | "unavailable" }
> {
  const member = await requireMember();
  try {
    return await readResourceAdmin(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-8.7: adds a resource. Reads only `category`, `title`, `description`, and `url`. */
export async function submitResourceAdd(formData: FormData): Promise<ResourceFormState> {
  const member = await requireMember();
  try {
    return await addResource(await deps(), member, {
      category: formData.get("category"),
      title: formData.get("title"),
      description: formData.get("description"),
      url: formData.get("url"),
    });
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-8.7, FR-10.2: saves an edit, or edits and approves a pending suggestion when the form was
 * submitted with the approve button (`intent=approve`).
 */
export async function submitResourceSave(
  id: string,
  formData: FormData,
): Promise<ResourceFormState> {
  const member = await requireMember();
  try {
    return await saveResource(await deps(), member, {
      id,
      approve: formData.get("intent") === "approve",
      category: formData.get("category"),
      title: formData.get("title"),
      description: formData.get("description"),
      url: formData.get("url"),
    });
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.2: rejects a pending suggestion. */
export async function submitResourceRejection(id: string): Promise<ResourceFormState> {
  const member = await requireMember();
  try {
    return await rejectResource(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-8.7: removes a resource. */
export async function submitResourceRemoval(id: string): Promise<ResourceFormState> {
  const member = await requireMember();
  try {
    return await removeResource(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-8.7, FR-10.3: the Organizer checked the link, so its flags are cleared. */
export async function submitResourceChecked(id: string): Promise<ResourceFormState> {
  const member = await requireMember();
  try {
    return await markResourceChecked(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}
