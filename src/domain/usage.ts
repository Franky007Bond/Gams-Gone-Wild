// Usage analytics for Organizers (REQ-019; FR-10.7, FR-13.1, FR-13.2; SC-001, SC-003, SC-006).
// Pure functions: no React, Next.js, or vendor imports (DR-2). Everything here is about the
// first-party aggregate counter, which holds an event name, a day, and a count and nothing else:
// no type below has a member, a cookie, a health value, or a per-person field.
import type { AnalyticsEventName } from "./analytics-events";
import { addDays, weekStart } from "./training";

/**
 * SC-006: the only events a browser may ask the server to count. Every other event is counted by
 * the server itself, after it has done the thing being counted (a saved activity, an opened
 * resource), so a browser cannot inflate those numbers by asking.
 */
export const BROWSER_EVENT_NAMES = [
  "page_view",
  "import_error",
] as const satisfies readonly AnalyticsEventName[];

export type BrowserEventName = (typeof BROWSER_EVENT_NAMES)[number];

/**
 * AC-02: a report from the browser is exactly `{ event: <browser event name> }`. Any other shape
 * is refused whole: an extra field (a user id, a cookie value, a health value, raw import data, a
 * page address) is never "cleaned up" and counted, because a caller that sends it is not the
 * application's own code. Returns the event name, or null.
 */
export function parseBrowserEvent(input: unknown): BrowserEventName | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "event") return null;
  const event = (input as { event: unknown }).event;
  return typeof event === "string" && (BROWSER_EVENT_NAMES as readonly string[]).includes(event)
    ? (event as BrowserEventName)
    : null;
}

/** The days the database function needs, from today's date (the server's calendar day, UTC). */
export function usageWindow(today: string): { weekStart: string; monthStart: string } {
  return { weekStart: weekStart(today), monthStart: addDays(today, -29) };
}

/** One event's totals as the database function returns them. Server-only. */
export interface UsageRow {
  eventName: string;
  thisWeek: number;
  last30Days: number;
  total: number;
}

export interface UsageEventView {
  name: AnalyticsEventName;
  thisWeek: number;
  last30Days: number;
  total: number;
}

export interface UsageGroupView {
  id: UsageGroupId;
  events: UsageEventView[];
}

/** What the dashboard receives: counts per named event, in named groups. Nothing else. */
export interface UsageView {
  groups: UsageGroupView[];
}

export type UsageGroupId = "visits" | "logging" | "motivation" | "email";

/** FR-13.1: every counted event belongs to exactly one dashboard group. */
export const USAGE_GROUPS: ReadonlyArray<{
  id: UsageGroupId;
  events: readonly AnalyticsEventName[];
}> = [
  { id: "visits", events: ["page_view", "badge_shelf_opened"] },
  {
    id: "logging",
    events: [
      "activity_log_started",
      "activity_saved_manual",
      "activity_saved_import",
      "import_error",
    ],
  },
  {
    id: "motivation",
    events: ["motivation_used", "mood_picker_used", "favorite_saved", "resource_opened"],
  },
  { id: "email", events: ["weekly_email_opt_in"] },
];

function whole(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Builds the view a browser may receive. Every allowlisted event appears, with zeros when it has
 * not been counted yet; a row whose name is not on the allowlist is dropped, so nothing the
 * database returns can add a label or a figure the specification does not name (SC-006).
 */
export function toUsageView(rows: readonly UsageRow[]): UsageView {
  const byName = new Map<string, UsageRow>();
  for (const row of rows) byName.set(row.eventName, row);
  return {
    groups: USAGE_GROUPS.map((group) => ({
      id: group.id,
      events: group.events.map((name) => {
        const row = byName.get(name);
        return {
          name,
          thisWeek: whole(row?.thisWeek ?? 0),
          last30Days: whole(row?.last30Days ?? 0),
          total: whole(row?.total ?? 0),
        };
      }),
    })),
  };
}
