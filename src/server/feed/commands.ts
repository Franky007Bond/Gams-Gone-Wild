// Application commands for the feed and cheers (OD-003). Called by Server Components and Server
// Actions. Each one verifies the member first (SC-001), reads only the fields it names from the
// form (SC-002), and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type { FeedItemView, GroupSummaryView } from "@/domain/feed";
import { HOME_FEED_LIMIT } from "@/domain/feed";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import { createFeedStore } from "@/server/adapters/supabase-feed";
import { recheckBadges } from "@/server/badges/commands";
import {
  giveCheer,
  readFeed,
  readGroupSummary,
  takeBackCheer,
  type CheerResult,
  type FeedDeps,
} from "./service";

async function deps(): Promise<FeedDeps> {
  const store = await cookies();
  return {
    store: createFeedStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    now: () => new Date(),
  };
}

/** The feed page. Throws when persistence is unavailable. */
export async function readOwnFeed(): Promise<FeedItemView[]> {
  const member = await requireMember();
  return readFeed(await deps(), member);
}

/** The feed page's totals and highlights. Throws when persistence is unavailable. */
export async function readOwnGroupSummary(): Promise<GroupSummaryView> {
  await requireMember();
  return readGroupSummary(await deps());
}

/**
 * For the home screen, which stays reachable without a session: the most recent entries, or null
 * when nobody is signed in. Reads nothing without a verified member (SC-001).
 */
export async function readRecentFeedIfSignedIn(): Promise<FeedItemView[] | null> {
  const member = await getCurrentMember();
  return member ? readFeed(await deps(), member, HOME_FEED_LIMIT) : null;
}

/** The home screen's group totals and highlights; null when nobody is signed in. */
export async function readGroupSummaryIfSignedIn(): Promise<GroupSummaryView | null> {
  const member = await getCurrentMember();
  return member ? readGroupSummary(await deps()) : null;
}

/**
 * A cheer button (FR-6.2, FR-6.3). Reads only `reaction`. A first cheer may complete the
 * Cheerleader badge criterion, so badges are rechecked; that step never throws (FR-5.11).
 */
export async function submitCheer(activityId: string, formData: FormData): Promise<CheerResult> {
  const member = await requireMember();
  try {
    const result = await giveCheer(await deps(), member, activityId, formData.get("reaction"));
    if (result.status === "saved" && result.change === "created") await recheckBadges(member.id);
    return result;
  } catch {
    return { status: "unavailable" };
  }
}

/** Take back the member's own cheer (FR-6.3). */
export async function submitCheerRemove(activityId: string): Promise<CheerResult> {
  const member = await requireMember();
  try {
    return await takeBackCheer(await deps(), member, activityId);
  } catch {
    return { status: "unavailable" };
  }
}
