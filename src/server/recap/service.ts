// Application rules for the weekly recap and its unsubscribe link (REQ-021; FR-9.2-FR-9.4;
// SC-006, SC-014). Depends only on the ports below, never on Supabase, Resend, or Next.js (DR-2,
// DR-5). The protected trigger and the Sunday schedule are REQ-022's route handlers; this module
// sends each opted-in member at most one email per ISO week (persisted sent record plus provider
// idempotency key, SC-014) and never retries.
import { utcDate } from "@/domain/activity";
import { toOwnActivityView } from "@/domain/mappers";
import { weekStart } from "@/domain/training";
import { buildRecapWeek, isoWeekOf, recapIdempotencyKey, type IsoWeek } from "@/domain/recap";
import type { ActivityRow } from "@/domain/records";
import type { EmailAdapter } from "@/server/adapters";
import { renderRecapEmail } from "./render";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "./token";

export interface RecapMember {
  id: string;
  email: string;
}

export interface RecapStore {
  /** Members whose weekly email setting is on (FR-9.2). Members who opted out are never listed. */
  listOptedInMembers(): Promise<RecapMember[]>;
  /** One member's own activities and nobody else's (AC-04). */
  listOwnActivities(userId: string): Promise<ActivityRow[]>;
  /** Active Astro lines for the recap moment (FR-12.1). */
  listAstroLines(): Promise<string[]>;
  setWeeklyEmail(userId: string, enabled: boolean): Promise<void>;
  /** Ids of members whose recap for this ISO week was already accepted (SC-014). */
  listSentMemberIds(week: IsoWeek): Promise<Set<string>>;
  /** Writes the sent record once the provider accepted the message. Repeating it is harmless. */
  recordSent(userId: string, week: IsoWeek): Promise<void>;
}

export interface RecapDeps {
  store: RecapStore;
  email: Pick<EmailAdapter, "send">;
  now: () => Date;
  random: () => number;
  /** Public origin of the app, no trailing slash. */
  siteUrl: string;
  unsubscribeSecret: string | undefined;
  /** Gap between two sends, to stay under the provider's request rate. */
  pause: (ms: number) => Promise<void>;
}

/** Counts only: nothing about a member leaves this module in a result (SC-006, SC-007). */
export interface RecapRun {
  considered: number;
  sent: number;
  /** Already sent earlier in the same ISO week: not sent again. */
  skipped: number;
  failed: number;
}

/** Resend allows two requests a second by default; stay below it. */
export const SEND_GAP_MS = 600;

export function unsubscribeUrl(siteUrl: string, userId: string, secret: string | undefined) {
  return `${siteUrl}/unsubscribe?t=${signUnsubscribeToken(userId, secret)}`;
}

async function pickAstroLine(deps: RecapDeps): Promise<string | null> {
  try {
    const lines = await deps.store.listAstroLines();
    if (lines.length === 0) return null;
    const index = Math.min(lines.length - 1, Math.floor(deps.random() * lines.length));
    return lines[index] as string;
  } catch {
    return null;
  }
}

/**
 * FR-9.3: sends each opted-in member their own week in numbers, one Astro line, a nudge, and an
 * unsubscribe link. A member whose recap for this ISO week is already recorded is skipped (AC-02).
 * One member's failure does not stop the others and is only counted. Throws only when the member
 * list or the sent record cannot be read, so the caller can report the whole run as failed: with
 * no record to check, sending could mean a second email.
 */
export async function sendWeeklyRecaps(deps: RecapDeps): Promise<RecapRun> {
  const members = await deps.store.listOptedInMembers();
  const today = utcDate(deps.now());
  const iso = isoWeekOf(weekStart(today));
  const alreadySent = await deps.store.listSentMemberIds(iso);
  const astroLine = await pickAstroLine(deps);
  const run: RecapRun = { considered: members.length, sent: 0, skipped: 0, failed: 0 };

  let attempted = 0;
  for (const member of members) {
    if (alreadySent.has(member.id)) {
      run.skipped += 1;
      continue;
    }
    if (attempted > 0) await deps.pause(SEND_GAP_MS);
    attempted += 1;
    try {
      const rows = await deps.store.listOwnActivities(member.id);
      const week = buildRecapWeek(rows.map(toOwnActivityView), today);
      const url = unsubscribeUrl(deps.siteUrl, member.id, deps.unsubscribeSecret);
      const message = renderRecapEmail({ week, astroLine, unsubscribeUrl: url });
      const accepted = await deps.email.send({
        to: member.email,
        ...message,
        unsubscribeUrl: url,
        idempotencyKey: recapIdempotencyKey(member.id, iso),
      });
      if (!accepted) {
        run.failed += 1;
        continue;
      }
      run.sent += 1;
      // The email is out. If the record cannot be written, the provider key still stops a second
      // send for 24 hours; the member is not counted as failed, because they got their recap.
      await deps.store.recordSent(member.id, iso).catch(() => {});
    } catch {
      run.failed += 1;
    }
  }
  return run;
}

export type UnsubscribeResult =
  { status: "unsubscribed" } | { status: "invalid" } | { status: "unavailable" };

/**
 * FR-9.4, AC-03: switches the weekly email off for the member the link was made for. A link that
 * does not verify changes nothing and says nothing about whether the member exists. Pressing it
 * twice is harmless.
 */
export async function unsubscribeByToken(
  deps: Pick<RecapDeps, "store" | "unsubscribeSecret">,
  token: unknown,
): Promise<UnsubscribeResult> {
  let userId: string | null;
  try {
    userId = verifyUnsubscribeToken(token, deps.unsubscribeSecret);
  } catch {
    return { status: "unavailable" };
  }
  if (userId === null) return { status: "invalid" };
  try {
    await deps.store.setWeeklyEmail(userId, false);
    return { status: "unsubscribed" };
  } catch {
    return { status: "unavailable" };
  }
}
