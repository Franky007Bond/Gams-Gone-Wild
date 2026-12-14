// Supabase adapter for the first-party aggregate counter (AQ-11, SC-006). Server-only. The counter
// is written only through public.record_event, which accepts an event name and nothing else, and
// only the service role may run it; the table has no identity, cookie, or per-person column.
import { createAdminClient } from "./supabase-admin";

export interface EventCounter {
  /** Adds one to today's count for the event name. */
  increment(eventName: string): Promise<void>;
}

export function createEventCounter(
  env: Record<string, string | undefined> = process.env,
): EventCounter {
  return {
    async increment(eventName) {
      const { error } = await createAdminClient(env).rpc("record_event", {
        p_event_name: eventName,
      });
      if (error) throw new Error("could not count event");
    },
  };
}
