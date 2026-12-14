// The server-side analytics event boundary (FR-13.1, SC-006). Every count goes through here: only
// an allowlisted event name is accepted, nothing else can be attached to it, and a failure never
// reaches the member. REQ-019 builds the Organizer dashboard on the same counter.
import { isAnalyticsEventName } from "@/domain/analytics-events";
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
