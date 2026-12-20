// Application rules for badges (REQ-012; FR-5.1-FR-5.13; SC-001, SC-002, SC-003). Depends only on
// the ports below, never on Supabase or Next.js types (DR-2, DR-5). The member id always comes
// from the verified session; nothing in any input can name who receives a badge.
import { utcDate } from "@/domain/activity";
import type { NewBadge } from "@/domain/activity";
import {
  buildGroupBadges,
  buildShelf,
  earnedGroupKeys,
  earnedMemberKeys,
  readCatalogue,
  type BadgeShelfView,
  type GroupBadgeView,
  type GroupFacts,
  type MemberFacts,
} from "@/domain/badges";
import type { BadgeCatalogueRow } from "@/domain/records";
import type { ActivityEffects } from "@/server/activities/service";
import type { SessionUser } from "@/server/access/service";

/**
 * Reads, scoped to what the signed-in member may see. The Supabase adapter runs under the
 * member's own session, so row-level policies apply on top of the explicit `userId` filters.
 */
export interface BadgeReadStore {
  /** Active rows are readable by every member; rows are validated by the domain before use. */
  readCatalogue(): Promise<BadgeCatalogueRow[]>;
  /** The member's own sessions and counts. `today` is added by the service. */
  readMemberFacts(userId: string): Promise<Omit<MemberFacts, "today">>;
  /** Badge key to the time it was earned, for this member. */
  listEarned(userId: string): Promise<Map<string, string>>;
  listEarnedGroup(): Promise<Map<string, string>>;
  /** Keys of this member's badges whose celebration has not been shown yet, oldest first. */
  listUnseen(userId: string): Promise<string[]>;
}

/**
 * Writes and group-wide reads. Awards are server-only (SC-004): members cannot write a badge, and
 * group facts need every member's activities. The Supabase adapter uses the service role here and
 * returns only totals and flags, never another member's rows.
 */
export interface BadgeAwardStore {
  readGroupFacts(): Promise<{ facts: GroupFacts; challengeId: string | null }>;
  /**
   * Inserts the awards that do not exist yet and returns the keys this call created. An award
   * that exists is left alone and not returned, so two saves racing each other cannot both
   * announce it, and nothing already earned is ever changed or removed (FR-5.3).
   */
  awardMember(userId: string, keys: readonly string[]): Promise<string[]>;
  awardGroup(awards: readonly { key: string; challengeId: string | null }[]): Promise<string[]>;
  /** Marks these badges of the member as celebrated. Only unseen rows change; others are left alone. */
  markSeen(userId: string, keys: readonly string[]): Promise<void>;
}

export interface BadgeDeps {
  reads: BadgeReadStore;
  awards: BadgeAwardStore;
  now: () => Date;
}

/** FR-5.5: the member's earned badges and teasers for the next ones. */
export async function readShelf(deps: BadgeDeps, member: SessionUser): Promise<BadgeShelfView> {
  const rules = readCatalogue(await deps.reads.readCatalogue());
  const [facts, earned] = await Promise.all([
    deps.reads.readMemberFacts(member.id),
    deps.reads.listEarned(member.id),
  ]);
  return buildShelf(rules, earned, { ...facts, today: utcDate(deps.now()) });
}

/** FR-5.6: the group badges for the home screen. */
export async function readGroupBadges(deps: BadgeDeps): Promise<GroupBadgeView[]> {
  const rules = readCatalogue(await deps.reads.readCatalogue());
  return buildGroupBadges(rules, await deps.reads.listEarnedGroup());
}

/**
 * FR-5.1, FR-5.2, FR-5.12: awards every member and group badge whose criterion is true and not yet
 * earned, in one pass, and returns what was newly earned. Badges are state-based and insert-only:
 * a failure part-way leaves no partial or duplicate award, and the next evaluation (the next
 * activity change, cheer, favorite, or approval) awards whatever is still missing. Member and
 * group awards are independent, so one failing never hides the other.
 */
export async function evaluateBadges(deps: BadgeDeps, userId: string): Promise<NewBadge[]> {
  const rules = readCatalogue(await deps.reads.readCatalogue());
  if (rules.length === 0) return [];
  const names = new Map(rules.map((rule) => [rule.key, rule.name]));
  const newBadges: NewBadge[] = [];
  let failed = false;

  try {
    const facts = { ...(await deps.reads.readMemberFacts(userId)), today: utcDate(deps.now()) };
    const earned = await deps.reads.listEarned(userId);
    const missing = earnedMemberKeys(rules, facts).filter((key) => !earned.has(key));
    if (missing.length > 0) {
      for (const key of await deps.awards.awardMember(userId, missing)) {
        newBadges.push({ key, name: names.get(key) ?? key });
      }
    }
  } catch {
    failed = true;
  }

  try {
    const { facts, challengeId } = await deps.awards.readGroupFacts();
    const earned = await deps.reads.listEarnedGroup();
    const missing = earnedGroupKeys(rules, facts).filter((key) => !earned.has(key));
    if (missing.length > 0) {
      const awards = missing.map((key) => ({
        key,
        // Only the challenge badge points at a challenge.
        challengeId:
          rules.find((rule) => rule.key === key)?.kind === "challenge_completed"
            ? challengeId
            : null,
      }));
      for (const key of await deps.awards.awardGroup(awards)) {
        newBadges.push({ key, name: names.get(key) ?? key, group: true });
      }
    }
  } catch {
    failed = true;
  }

  // A part failed and nothing was awarded: tell the caller, which keeps the saved change.
  if (failed && newBadges.length === 0) throw new Error("badge evaluation failed");
  return newBadges;
}

/**
 * The member's badges that were earned but whose celebration has not been shown yet. Badges that
 * left the active catalogue are skipped: there is no name to show for them.
 */
export async function readUnseenBadges(deps: BadgeDeps, userId: string): Promise<NewBadge[]> {
  const keys = await deps.reads.listUnseen(userId);
  if (keys.length === 0) return [];
  const names = new Map(
    readCatalogue(await deps.reads.readCatalogue()).map((r) => [r.key, r.name]),
  );
  const unseen: NewBadge[] = [];
  for (const key of keys) {
    const name = names.get(key);
    if (name !== undefined) unseen.push({ key, name });
  }
  return unseen;
}

/** The recalculation step that runs after every activity change (FR-5.1, FR-2.18). */
export function createBadgeEffects(deps: BadgeDeps): ActivityEffects {
  return {
    async afterChange(userId) {
      const newBadges = await evaluateBadges(deps, userId);
      // The save screen celebrates these right now, so the app frame must not do it again later.
      const shownNow = newBadges.filter((badge) => !badge.group).map((badge) => badge.key);
      if (shownNow.length > 0) {
        try {
          await deps.awards.markSeen(userId, shownNow);
        } catch {
          // A failed mark only means one more celebration later; the award itself stands.
        }
      }
      return { newBadges };
    },
  };
}
