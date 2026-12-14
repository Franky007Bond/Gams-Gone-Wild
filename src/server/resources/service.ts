// Application rules for the resource library (REQ-015; FR-8.1-FR-8.8, FR-10.1-FR-10.3; SC-001,
// SC-003, SC-009, SC-016). Depends only on the ports below, never on Supabase or Next.js types
// (DR-2, DR-5). The member id always comes from the verified session; the browser supplies only
// search text, a category, a resource id, and form fields.
//
// Members can read approved resources, suggest one (stored as pending), and report a broken link.
// Everything that changes live content checks the Organizer role here on every call, and the
// database policies refuse the same writes independently (SC-001, SC-016). Nothing here fetches an
// address: a "check" is an Organizer's decision, recorded by clearing the flag.
import {
  filterResources,
  isResourceId,
  parseResourceEntry,
  parseResourceFilter,
  parseResourceSuggestion,
  toAdminView,
  toResourceView,
  type ResourceAdminOverview,
  type ResourceAdminRow,
  type ResourceEntry,
  type ResourceFormState,
  type ResourceRow,
  type ResourceSuggestionInput,
  type ResourceView,
} from "@/domain/resources";
import type { SessionUser } from "@/server/access/service";

export type ResourceFlagSource = "member_report" | "system_detected";

/**
 * Member-session persistence. Reads are of approved rows only; the Supabase adapter runs under the
 * member's own session, so row-level policies enforce the same rules (SC-001, SC-016). Flags are
 * written with the service role because members may not read the flag table.
 */
export interface ResourceStore {
  isOrganizer(userId: string): Promise<boolean>;
  listApproved(): Promise<ResourceRow[]>;
  getApproved(id: string): Promise<ResourceRow | null>;
  /** Stores a pending suggestion for the member. It can never be stored as approved. */
  createSuggestion(userId: string, suggestion: ResourceSuggestionInput): Promise<void>;
  /** Raises one open flag for the resource; does nothing when one is already open. */
  flagResource(
    resourceId: string,
    source: ResourceFlagSource,
    reportedBy: string | null,
  ): Promise<void>;
}

/** Organizer persistence, under the Organizer's own session (row-level policies apply). */
export interface ResourceAdminStore {
  /** Pending and approved resources, oldest first. Rejected ones are kept but not listed. */
  listAll(): Promise<ResourceAdminRow[]>;
  /** Ids of resources with an open flag. Ids only. */
  listFlaggedIds(): Promise<string[]>;
  /** Adds an approved resource, reviewed by the Organizer. */
  create(entry: ResourceEntry, reviewerId: string): Promise<void>;
  /**
   * Replaces the editable fields. With `approvedBy`, only a pending resource changes and it goes
   * live in the same write; without it, only an approved resource changes. Says whether a row
   * was changed.
   */
  update(id: string, entry: ResourceEntry, approvedBy?: string): Promise<boolean>;
  /** Marks a pending suggestion rejected, reviewed by the Organizer. Says whether a row changed. */
  reject(id: string, reviewerId: string): Promise<boolean>;
  /** Deletes the resource and, with it, its flags. Says whether a row was deleted. */
  remove(id: string): Promise<boolean>;
  /** Closes every open flag on the resource. */
  resolveFlags(id: string): Promise<void>;
}

export interface ResourceDeps {
  store: ResourceStore;
  admin: ResourceAdminStore;
}

// ---------------------------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------------------------

export type ResourceLibraryResult =
  | { status: "ok"; resources: ResourceView[]; canManage: boolean }
  | { status: "invalid" }
  | { status: "unavailable" };

/**
 * FR-8.1 to FR-8.3: the approved resources that match the search and category. An empty search and
 * no category list everything. A stored address that fails the check is left out, so nothing
 * unsafe reaches a link (SC-009). `canManage` only decides whether the screen offers a link to the
 * Organizer page; that page and every write check the role again.
 */
export async function readResourceLibrary(
  deps: ResourceDeps,
  member: SessionUser,
  input: { query?: unknown; category?: unknown },
): Promise<ResourceLibraryResult> {
  const filter = parseResourceFilter(input);
  if (!filter) return { status: "invalid" };
  try {
    const [rows, canManage] = await Promise.all([
      deps.store.listApproved(),
      deps.store.isOrganizer(member.id),
    ]);
    const resources = filterResources(rows, filter).flatMap((row) => toResourceView(row) ?? []);
    return { status: "ok", resources, canManage };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-8.4, FR-8.5, SC-016: a suggested resource is stored as pending, attributed to the suggester,
 * and stays out of the library until an Organizer approves it. Nothing in the member path can
 * approve, edit, or remove content.
 */
export async function submitResourceSuggestion(
  deps: ResourceDeps,
  member: SessionUser,
  raw: { category: unknown; title: unknown; url: unknown; note: unknown },
): Promise<ResourceFormState> {
  const parsed = parseResourceSuggestion(raw);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    await deps.store.createSuggestion(member.id, parsed.value);
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}

export type ReportResourceResult =
  | { status: "reported" }
  | { status: "not_found" }
  | { status: "invalid" }
  | { status: "unavailable" };

/** FR-8.6: one action flags an approved resource for Organizers. The resource stays listed. */
export async function reportResource(
  deps: ResourceDeps,
  member: SessionUser,
  resourceId: unknown,
): Promise<ReportResourceResult> {
  if (!isResourceId(resourceId)) return { status: "invalid" };
  try {
    if (!(await deps.store.getApproved(resourceId))) return { status: "not_found" };
    await deps.store.flagResource(resourceId, "member_report", member.id);
    return { status: "reported" };
  } catch {
    return { status: "unavailable" };
  }
}

// ---------------------------------------------------------------------------------------------
// Organizers (FR-8.7, FR-10.1-FR-10.3)
// ---------------------------------------------------------------------------------------------

export type ResourceAdminReadResult =
  | { status: "ok"; overview: ResourceAdminOverview }
  | { status: "forbidden" }
  | { status: "unavailable" };

/** The Organizer's queue of suggestions, flagged links, and the live library. */
export async function readResourceAdmin(
  deps: ResourceDeps,
  member: SessionUser,
): Promise<ResourceAdminReadResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const [rows, flaggedIds] = await Promise.all([
      deps.admin.listAll(),
      deps.admin.listFlaggedIds(),
    ]);
    const flagged = new Set(flaggedIds);
    const overview: ResourceAdminOverview = { pending: [], flagged: [], approved: [] };
    for (const row of rows) {
      const isFlagged = row.status === "approved" && flagged.has(row.id);
      const view = toAdminView(row, isFlagged);
      if (row.status === "pending") overview.pending.push(view);
      else if (isFlagged) overview.flagged.push(view);
      else overview.approved.push(view);
    }
    return { status: "ok", overview };
  } catch {
    return { status: "unavailable" };
  }
}

type OrganizerResult =
  { status: "done" } | Exclude<ResourceFormState, { status: "idle" | "saved" }>;

/** Runs an Organizer-only change after the role check; a refusal changes nothing. */
async function asOrganizer(
  deps: ResourceDeps,
  member: SessionUser,
  change: () => Promise<OrganizerResult>,
): Promise<OrganizerResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    return await change();
  } catch {
    return { status: "unavailable" };
  }
}

function toFormState(result: OrganizerResult): ResourceFormState {
  return result.status === "done" ? { status: "saved" } : result;
}

/** FR-8.7: an Organizer adds a resource. It goes live at once, reviewed by the Organizer. */
export async function addResource(
  deps: ResourceDeps,
  member: SessionUser,
  raw: { category: unknown; title: unknown; description: unknown; url: unknown },
): Promise<ResourceFormState> {
  return toFormState(
    await asOrganizer(deps, member, async () => {
      const parsed = parseResourceEntry(raw);
      if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
      await deps.admin.create(parsed.value, member.id);
      return { status: "done" };
    }),
  );
}

/**
 * FR-8.7, FR-10.2: an Organizer edits a resource. With `approve`, the edited suggestion goes live
 * in the same write. The Organizer role is checked before the fields are read, so a Member learns
 * nothing about what would have been valid.
 */
export async function saveResource(
  deps: ResourceDeps,
  member: SessionUser,
  input: {
    id: unknown;
    approve: boolean;
    category: unknown;
    title: unknown;
    description: unknown;
    url: unknown;
  },
): Promise<ResourceFormState> {
  return toFormState(
    await asOrganizer(deps, member, async () => {
      if (!isResourceId(input.id)) return { status: "not_found" };
      const parsed = parseResourceEntry(input);
      if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
      const changed = await deps.admin.update(
        input.id,
        parsed.value,
        input.approve ? member.id : undefined,
      );
      return changed ? { status: "done" } : { status: "not_found" };
    }),
  );
}

/** FR-10.2: an Organizer rejects a pending suggestion. It never goes live. */
export async function rejectResource(
  deps: ResourceDeps,
  member: SessionUser,
  id: unknown,
): Promise<ResourceFormState> {
  return toFormState(
    await asOrganizer(deps, member, async () => {
      if (!isResourceId(id)) return { status: "not_found" };
      return (await deps.admin.reject(id, member.id))
        ? { status: "done" }
        : { status: "not_found" };
    }),
  );
}

/** FR-8.7: an Organizer removes a resource from the library. */
export async function removeResource(
  deps: ResourceDeps,
  member: SessionUser,
  id: unknown,
): Promise<ResourceFormState> {
  return toFormState(
    await asOrganizer(deps, member, async () => {
      if (!isResourceId(id)) return { status: "not_found" };
      return (await deps.admin.remove(id)) ? { status: "done" } : { status: "not_found" };
    }),
  );
}

/** FR-8.7, FR-10.3: an Organizer has checked the link and clears its flags. */
export async function markResourceChecked(
  deps: ResourceDeps,
  member: SessionUser,
  id: unknown,
): Promise<ResourceFormState> {
  return toFormState(
    await asOrganizer(deps, member, async () => {
      if (!isResourceId(id)) return { status: "not_found" };
      await deps.admin.resolveFlags(id);
      return { status: "done" };
    }),
  );
}
