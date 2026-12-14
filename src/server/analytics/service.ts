// Application rules for the usage-analytics dashboard (REQ-019; FR-10.7, FR-13.1; SC-001, SC-003,
// SC-006). Depends only on the port below, never on Supabase or Next.js types (DR-2, DR-5). The
// member id always comes from the verified session.
//
// The Organizer role is checked first, on every call, and a refusal reads nothing. The database
// function refuses a non-Organizer independently, and the counter table holds no member, so even
// a role-check bug could only ever expose event totals (SC-001, SC-006).
import { toUsageView, usageWindow, type UsageRow, type UsageView } from "@/domain/usage";
import type { SessionUser } from "@/server/access/service";
import type { OrganizerReadResult } from "@/server/organizer/service";

/** Reads the aggregate counter under the Organizer's own session (row-level policies apply). */
export interface UsageStore {
  isOrganizer(userId: string): Promise<boolean>;
  /** One row per counted event: totals for this week, the last 30 days, and all time. */
  usageTotals(window: ReturnType<typeof usageWindow>): Promise<UsageRow[]>;
}

export interface UsageDeps {
  store: UsageStore;
  now: () => Date;
}

/** FR-10.7: the usage dashboard for Organizers. A Member gets "forbidden" and no figures. */
export async function readUsageAnalytics(
  deps: UsageDeps,
  member: SessionUser,
): Promise<OrganizerReadResult<UsageView>> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const today = deps.now().toISOString().slice(0, 10);
    return { status: "ok", view: toUsageView(await deps.store.usageTotals(usageWindow(today))) };
  } catch {
    return { status: "unavailable" };
  }
}
