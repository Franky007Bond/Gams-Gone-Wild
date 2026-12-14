// Group health for Organizers (REQ-016; FR-10.6, FR-10.7, FR-13.3, FR-13.7; SC-003, SC-019). Pure
// functions: no React, Next.js, or vendor imports (DR-2). The figures are whole-group numbers; no
// member id, name, or per-member row exists in any type here.
import { addDays, weekStart } from "./training";

/** FR-13.3: a member with no session for at least this many days is counted as inactive. */
export const INACTIVE_DAYS = 14;

/** FR-13.7: the inactive count is shown as a number only from this many members upward. */
export const INACTIVE_DISCLOSURE_MIN = 3;

/** The figures as the database function returns them. Server-only: never sent to a browser. */
export interface HealthFigures {
  members: number;
  activeThisWeek: number;
  sessionsThisWeek: number;
  minutesThisWeek: number;
  sessionsTotal: number;
  minutesTotal: number;
  /** Exact count. Only `bucketInactive` may turn it into something a browser receives. */
  inactive: number;
}

/** Pending and flagged content across videos, quotes, and resource links (FR-13.3). */
export interface ContentCounts {
  pending: number;
  flagged: number;
}

/** SC-019: either the exact number (3 or more) or "fewer than 3". Never the raw smaller count. */
export type InactiveCount = { kind: "count"; count: number } | { kind: "fewer_than_3" };

export interface GroupHealthView {
  members: number;
  activeThisWeek: number;
  sessionsThisWeek: number;
  hoursThisWeek: number;
  sessionsTotal: number;
  hoursTotal: number;
  inactive: InactiveCount;
  pendingContent: number;
  flaggedContent: number;
}

/** FR-13.7, SC-019: 0, 1, and 2 become "fewer than 3"; 3 or more is shown as it is. */
export function bucketInactive(count: number): InactiveCount {
  return count >= INACTIVE_DISCLOSURE_MIN
    ? { kind: "count", count: Math.floor(count) }
    : { kind: "fewer_than_3" };
}

/** The days the database function needs, from today's date (the server's calendar day). */
export function healthWindow(today: string): {
  weekStart: string;
  weekEnd: string;
  inactiveSince: string;
} {
  const start = weekStart(today);
  return {
    weekStart: start,
    weekEnd: addDays(start, 6),
    // No session on or after this day means the last one was at least INACTIVE_DAYS days ago.
    inactiveSince: addDays(today, -(INACTIVE_DAYS - 1)),
  };
}

function hours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

/** Builds the view a browser may receive. The exact inactive count is bucketed here (SC-019). */
export function toGroupHealthView(figures: HealthFigures, content: ContentCounts): GroupHealthView {
  return {
    members: figures.members,
    activeThisWeek: figures.activeThisWeek,
    sessionsThisWeek: figures.sessionsThisWeek,
    hoursThisWeek: hours(figures.minutesThisWeek),
    sessionsTotal: figures.sessionsTotal,
    hoursTotal: hours(figures.minutesTotal),
    inactive: bucketInactive(figures.inactive),
    pendingContent: content.pending,
    flaggedContent: content.flagged,
  };
}
