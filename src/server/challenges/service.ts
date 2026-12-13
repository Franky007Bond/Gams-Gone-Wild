// Application rules for the group challenge (REQ-012; FR-4.20-FR-4.24; SC-001, SC-002, SC-003).
// Depends only on the ports below, never on Supabase or Next.js types (DR-2, DR-5). Whether the
// caller is an Organizer is checked here on every write, and again by the database policies.
import { utcDate } from "@/domain/activity";
import {
  challengeProgress,
  isChallengeId,
  parseChallengeInput,
  recentEnded,
  targetReached,
  type ChallengeDraft,
  type ChallengeFieldErrors,
  type ChallengeItem,
  type ChallengesView,
  type ChallengeView,
  type GroupPeriodTotals,
} from "@/domain/challenges";
import type { ChallengeRow } from "@/domain/records";
import type { ActivityEffects } from "@/server/activities/service";
import type { SessionUser } from "@/server/access/service";

/**
 * Reads and Organizer writes, under the member's own session: the row-level policies on
 * public.group_challenges apply independently of the checks in this service (SC-001).
 */
export interface ChallengeStore {
  isOrganizer(userId: string): Promise<boolean>;
  getActive(): Promise<ChallengeRow | null>;
  /** Ended challenges, newest first. */
  listEnded(limit: number): Promise<ChallengeRow[]>;
  /** The group's combined totals over the challenge period. Totals only, no member (SC-003). */
  periodTotals(challengeId: string): Promise<GroupPeriodTotals>;
  /** Ends the active challenge and starts the new one in one transaction (FR-4.23). */
  replaceActive(draft: ChallengeDraft): Promise<ChallengeRow>;
  /** Ends the challenge if it is active, and says whether it did. */
  end(id: string): Promise<ChallengeRow | null>;
}

/** The server-only write that records a reached target (SC-004). */
export interface ChallengeReachedStore {
  /**
   * Records the first time the target was reached, for an active challenge, and says whether this
   * call did. Of two saves racing each other only one gets true, so it is announced once.
   */
  claimReached(challengeId: string): Promise<boolean>;
}

export interface ChallengeDeps {
  store: ChallengeStore;
  reached: ChallengeReachedStore;
  now: () => Date;
}

export type StartChallengeResult =
  | { status: "saved"; challenge: ChallengeView }
  | { status: "invalid"; errors: ChallengeFieldErrors }
  | { status: "forbidden" }
  | { status: "unavailable" };

export type EndChallengeResult =
  | { status: "done" }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "unavailable" };

function toItem(row: ChallengeRow): ChallengeItem {
  return {
    id: row.id,
    metric: row.metric,
    target: Number(row.target),
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: row.status,
    targetReachedAt: row.target_reached_at,
    endedAt: row.ended_at,
  };
}

async function viewOf(deps: ChallengeDeps, row: ChallengeRow): Promise<ChallengeView> {
  const totals = await deps.store.periodTotals(row.id);
  return challengeProgress(toItem(row), totals, utcDate(deps.now()));
}

/** FR-4.21, FR-4.24: the active challenge with shared progress, and the short history. */
export async function readChallenges(deps: ChallengeDeps): Promise<ChallengesView> {
  const [active, ended] = await Promise.all([deps.store.getActive(), deps.store.listEnded(10)]);
  const history = recentEnded(ended.map(toItem));
  const byId = new Map(ended.map((row) => [row.id, row]));
  return {
    active: active ? await viewOf(deps, active) : null,
    history: await Promise.all(
      history.map((item) => viewOf(deps, byId.get(item.id) as ChallengeRow)),
    ),
  };
}

/** FR-4.20, FR-4.23: an Organizer starts a challenge, replacing the active one if there is one. */
export async function startChallenge(
  deps: ChallengeDeps,
  member: SessionUser,
  input: unknown,
): Promise<StartChallengeResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const parsed = parseChallengeInput(input, utcDate(deps.now()));
    if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
    const row = await deps.store.replaceActive(parsed.value);
    return { status: "saved", challenge: await viewOf(deps, row) };
  } catch (error) {
    // A database refusal of the Organizer-only write is a denial, not an outage (SC-001).
    return isDenied(error) ? { status: "forbidden" } : { status: "unavailable" };
  }
}

/** FR-4.23: an Organizer ends the active challenge. It moves to the history. */
export async function endChallenge(
  deps: ChallengeDeps,
  member: SessionUser,
  id: unknown,
): Promise<EndChallengeResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    if (!isChallengeId(id)) return { status: "not_found" };
    return (await deps.store.end(id)) ? { status: "done" } : { status: "not_found" };
  } catch (error) {
    return isDenied(error) ? { status: "forbidden" } : { status: "unavailable" };
  }
}

function isDenied(error: unknown): boolean {
  return error instanceof Error && error.name === "DeniedError";
}

/** Thrown by an adapter when the database refuses a write for lack of permission. */
export class DeniedError extends Error {
  constructor() {
    super("denied");
    this.name = "DeniedError";
  }
}

/**
 * FR-4.22: the recalculation step that runs after every activity change. When the group's total
 * for the active challenge has reached its target it records that once; the group badge itself is
 * awarded by the badge step that runs after this one (REQ-012). Reaching the target is permanent:
 * a later edit or deletion never takes it back.
 */
export function createChallengeEffects(deps: ChallengeDeps): ActivityEffects {
  return {
    async afterChange() {
      const active = await deps.store.getActive();
      if (!active || active.target_reached_at !== null) return { newBadges: [] };
      const totals = await deps.store.periodTotals(active.id);
      if (targetReached(toItem(active), totals)) await deps.reached.claimReached(active.id);
      return { newBadges: [] };
    },
  };
}
