// Application commands for badges (OD-003). Called by Server Components and the activity
// commands. Each one verifies the member first (SC-001) and returns view models, never rows
// (SC-003). Awards are written with the service role inside the adapter only (SC-004).
import { cookies } from "next/headers";
import type { NewBadge } from "@/domain/activity";
import type { BadgeShelfView, GroupBadgeView } from "@/domain/badges";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import type { ActivityEffects } from "@/server/activities/service";
import { createBadgeAwardStore, createBadgeReadStore } from "@/server/adapters/supabase-badges";
import {
  createBadgeEffects,
  evaluateBadges,
  readGroupBadges,
  readShelf,
  readUnseenBadges,
  type BadgeDeps,
} from "./service";

async function deps(): Promise<BadgeDeps> {
  const store = await cookies();
  return {
    reads: createBadgeReadStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    awards: createBadgeAwardStore(),
    now: () => new Date(),
  };
}

/** FR-5.5: the signed-in member's badge shelf. Throws when persistence is unavailable. */
export async function readOwnShelf(): Promise<BadgeShelfView> {
  const member = await requireMember();
  return readShelf(await deps(), member);
}

/**
 * FR-5.6: the group badges for the home screen, which stays reachable without a session. Null when
 * nobody is signed in; reads nothing without a verified member (SC-001).
 */
export async function readGroupBadgesIfSignedIn(): Promise<GroupBadgeView[] | null> {
  const member = await getCurrentMember();
  return member ? readGroupBadges(await deps()) : null;
}

/**
 * The member's earned badges whose celebration has not been shown yet. Null without a session or
 * when anything fails: a missing celebration must never break the screen around it.
 */
export async function readOwnUnseenBadges(): Promise<NewBadge[] | null> {
  try {
    const member = await getCurrentMember();
    return member ? await readUnseenBadges(await deps(), member.id) : null;
  } catch {
    return null;
  }
}

/** Marks the member's own badges as celebrated. Ignores anything that is not a list of keys. */
export async function markOwnBadgesSeen(keys: unknown): Promise<void> {
  try {
    const member = await getCurrentMember();
    if (!member) return;
    if (!Array.isArray(keys)) return;
    const clean = keys.filter((key): key is string => typeof key === "string").slice(0, 100);
    await (await deps()).awards.markSeen(member.id, clean);
  } catch {
    // The worst case is one more celebration next time.
  }
}

/** The badge step that runs after an activity change (FR-5.1). Wired in by activities. */
export async function badgeEffects(): Promise<ActivityEffects> {
  return createBadgeEffects(await deps());
}

/**
 * For the steps that change a badge criterion outside an activity: a cheer given, a favorite
 * saved, a suggestion approved (REQ-013, REQ-014, REQ-015). Pass the verified member's id, or
 * for an approval the suggester's id. Returns the badges newly earned; never throws.
 */
export async function recheckBadges(userId: string) {
  try {
    return await evaluateBadges(await deps(), userId);
  } catch {
    return [];
  }
}
