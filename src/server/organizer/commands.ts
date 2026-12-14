// Application commands for the Organizer console (REQ-016). Called by Server Components and
// Server Actions. Each one verifies the member first (SC-001), reads only the fields it names from
// the form (SC-002), and returns view models, never rows (SC-003). Every one is Organizer-only:
// the service checks the role on each call and the database policies refuse the same requests.
import { cookies } from "next/headers";
import type { GroupHealthView } from "@/domain/health";
import type { MotivationAdminFormState, MotivationAdminOverview } from "@/domain/motivation-admin";
import { requireMember } from "@/server/access/commands";
import { createOrganizerStore } from "@/server/adapters/supabase-organizer";
import {
  markVideoChecked,
  readGroupHealth,
  readOrganizerHome,
  readSuggestionQueue,
  rejectSuggestion,
  removeVideo,
  saveSuggestion,
  type ContentQueueCounts,
  type OrganizerDeps,
  type OrganizerReadResult,
} from "./service";

async function deps(): Promise<OrganizerDeps> {
  const store = await cookies();
  return {
    store: createOrganizerStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    now: () => new Date(),
  };
}

/** The Organizer home: what is waiting, as counts; "forbidden" for a Member. */
export async function readOrganizerHomeView(): Promise<OrganizerReadResult<ContentQueueCounts>> {
  const member = await requireMember();
  try {
    return await readOrganizerHome(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.1, FR-10.3: pending videos and quotes, and reported videos. */
export async function readSuggestionQueueView(): Promise<
  OrganizerReadResult<MotivationAdminOverview>
> {
  const member = await requireMember();
  try {
    return await readSuggestionQueue(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-10.2: saves an edit, or edits and approves a pending suggestion when the form was submitted
 * with the approve button (`intent=approve`). Reads only `kind`, `body`, `attribution`,
 * `videoUrl`, and `intent`.
 */
export async function submitSuggestionSave(
  id: string,
  formData: FormData,
): Promise<MotivationAdminFormState> {
  const member = await requireMember();
  try {
    return await saveSuggestion(await deps(), member, {
      id,
      approve: formData.get("intent") === "approve",
      kind: formData.get("kind"),
      body: formData.get("body"),
      attribution: formData.get("attribution"),
      videoUrl: formData.get("videoUrl"),
    });
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.2: rejects a pending suggestion. */
export async function submitSuggestionRejection(id: string): Promise<MotivationAdminFormState> {
  const member = await requireMember();
  try {
    return await rejectSuggestion(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.3: removes a reported video. */
export async function submitVideoRemoval(id: string): Promise<MotivationAdminFormState> {
  const member = await requireMember();
  try {
    return await removeVideo(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.3: the Organizer checked the video, so its reports are cleared. */
export async function submitVideoChecked(id: string): Promise<MotivationAdminFormState> {
  const member = await requireMember();
  try {
    return await markVideoChecked(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-10.6, FR-10.7: the anonymous group health view; "forbidden" for a Member. */
export async function readGroupHealthView(): Promise<OrganizerReadResult<GroupHealthView>> {
  const member = await requireMember();
  try {
    return await readGroupHealth(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}
