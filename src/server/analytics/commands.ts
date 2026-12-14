// Application commands for analytics (REQ-019). Called by Server Components and Server Actions.
// Each one verifies the member first (SC-001), reads nothing from a form that it does not name
// (SC-002), and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type { UsageView } from "@/domain/usage";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import { createUsageStore } from "@/server/adapters/supabase-usage";
import type { OrganizerReadResult } from "@/server/organizer/service";
import { recordBrowserEvent } from "./events";
import { readUsageAnalytics } from "./service";

/**
 * A report from the signed-in app: counts `page_view` or `import_error` and nothing else. The
 * caller must be a verified member, so a signed-out request cannot move the numbers; the member
 * is never read into the count, and an extra field in the report refuses it whole (AC-02). Says
 * nothing about the outcome: a count that fails must not change what the member sees.
 */
export async function reportBrowserEvent(report: unknown): Promise<void> {
  const member = await getCurrentMember();
  if (!member) return;
  await recordBrowserEvent(report);
}

/** FR-10.7: the usage dashboard; "forbidden" for a Member. */
export async function readUsageAnalyticsView(): Promise<OrganizerReadResult<UsageView>> {
  const member = await requireMember();
  try {
    const store = await cookies();
    return await readUsageAnalytics(
      {
        store: createUsageStore({
          getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
          set: (name, value, options) => store.set(name, value, options),
        }),
        now: () => new Date(),
      },
      member,
    );
  } catch {
    return { status: "unavailable" };
  }
}
