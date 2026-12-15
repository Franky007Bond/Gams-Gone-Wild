"use server";

import { reportBrowserCrash } from "@/server/monitoring/commands";

/**
 * FR-13.4: the crash screen reports that the app crashed in the browser. It takes no input at all,
 * so no error text, address, or member detail can travel with it (SC-007). Throttled in the
 * service, because anyone can call it. Never throws.
 */
export async function reportBrowserCrashAction(): Promise<void> {
  await reportBrowserCrash();
}
