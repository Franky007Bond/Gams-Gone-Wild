// The server-side analytics event boundary (FR-13.1, SC-006). Every count goes through here: only
// an allowlisted event name is accepted, nothing else can be attached to it, and a failure never
// reaches the member. The Organizer dashboard (REQ-019) reads the same counter.
import { isAnalyticsEventName } from "@/domain/analytics-events";
import { parseBrowserEvent } from "@/domain/usage";
import { createEventCounter, type EventCounter } from "@/server/adapters/supabase-events";

/**
 * Counts one use of an allowlisted event. Takes the name only: no member, no value, no detail.
 * Returns whether it was counted; it never throws, because counting must not break the action
 * the member asked for.
 */
export async function recordEvent(
  name: unknown,
  counter: () => EventCounter = createEventCounter,
): Promise<boolean> {
  if (!isAnalyticsEventName(name)) return false;
  try {
    await counter().increment(name);
    return true;
  } catch {
    return false;
  }
}

/**
 * Counts an event the browser reported (AC-01, AC-02). The report must be exactly
 * `{ event: "page_view" | "import_error" }`: a report with an extra field, or with an event the
 * server counts for itself, is refused whole and nothing is counted. Only the event name reaches
 * the counter. Never throws.
 */
export async function recordBrowserEvent(
  report: unknown,
  counter: () => EventCounter = createEventCounter,
): Promise<boolean> {
  const name = parseBrowserEvent(report);
  return name === null ? false : recordEvent(name, counter);
}
