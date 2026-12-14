"use server";

import { reportBrowserEvent } from "@/server/analytics/commands";

/**
 * The browser's one way to ask for a count (SC-006). It takes whatever the caller sent, because a
 * Server Action can be called with anything, and the boundary accepts exactly `{ event }` with a
 * browser event name. It returns nothing, so the answer cannot be used to probe the allowlist.
 */
export async function reportEventAction(report: unknown): Promise<void> {
  await reportBrowserEvent(report);
}
