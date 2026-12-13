// Application rules for the group feed and cheers (REQ-013; FR-6.1-FR-6.8; SC-001, SC-002,
// SC-003). Depends only on the ports below, never on Supabase or Next.js types (DR-2, DR-5). The
// member id always comes from the verified session; the browser supplies only an activity id and
// a reaction key.
import {
  FEED_LIMIT,
  buildFeed,
  buildHighlights,
  isActivityId,
  isReactionKey,
  type FeedItemView,
  type GroupSummaryView,
  type ReactionKey,
} from "@/domain/feed";
import { toGroupTotalsView } from "@/domain/mappers";
import type {
  CheerRow,
  FeedActivityRow,
  GroupTotalsRow,
  GroupWeekRow,
  ProfileRow,
} from "@/domain/records";
import { addDays, weekStart } from "@/domain/training";
import type { SessionUser } from "@/server/access/service";

/** How many weeks back the highlights look. PROVISIONAL: the specification gives no window. */
export const HIGHLIGHT_WEEKS = 12;

/**
 * Persistence for the feed. Reads come from the masked feed view, so another member's
 * only-totals activity arrives without its type and notes; writes touch only the caller's own
 * cheer. The Supabase adapter runs under the member's own session, so row-level policies enforce
 * the same rules independently (SC-001).
 */
export interface FeedStore {
  listFeed(limit: number): Promise<FeedActivityRow[]>;
  getFeedActivity(id: string): Promise<FeedActivityRow | null>;
  listProfiles(ids: string[]): Promise<ProfileRow[]>;
  listCheers(activityIds: string[]): Promise<CheerRow[]>;
  /** Creates or replaces the member's one reaction; says whether it is a first cheer. */
  setCheer(
    userId: string,
    activityId: string,
    reaction: ReactionKey,
  ): Promise<{ created: boolean }>;
  removeCheer(userId: string, activityId: string): Promise<boolean>;
  groupTotals(): Promise<GroupTotalsRow | null>;
  groupWeeks(from: string, to: string): Promise<GroupWeekRow[]>;
}

export interface FeedDeps {
  store: FeedStore;
  now: () => Date;
}

/** FR-6.1: recent activities of all members, newest first, with cheers shown as counts. */
export async function readFeed(
  deps: FeedDeps,
  member: SessionUser,
  limit: number = FEED_LIMIT,
): Promise<FeedItemView[]> {
  const rows = await deps.store.listFeed(limit);
  if (rows.length === 0) return [];
  const [profiles, cheers] = await Promise.all([
    deps.store.listProfiles([...new Set(rows.map((row) => row.user_id))]),
    deps.store.listCheers(rows.map((row) => row.id)),
  ]);
  return buildFeed({ rows, profiles, cheers, viewerId: member.id, limit });
}

/** FR-6.4, FR-6.5, FR-6.8: group totals and highlights, never an individual ranking. */
export async function readGroupSummary(deps: FeedDeps): Promise<GroupSummaryView> {
  const today = deps.now().toISOString().slice(0, 10);
  const from = addDays(weekStart(today), -7 * (HIGHLIGHT_WEEKS - 1));
  const [totals, weeks] = await Promise.all([
    deps.store.groupTotals(),
    deps.store.groupWeeks(from, today),
  ]);
  return {
    totals: toGroupTotalsView(
      totals ?? { sessions: 0, total_minutes: 0, total_ascent_m: 0, total_distance_km: 0 },
    ),
    highlights: buildHighlights(weeks),
  };
}

export type CheerResult =
  | { status: "saved"; change: "created" | "changed" }
  | { status: "removed" }
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "own_activity" }
  | { status: "unavailable" };

/**
 * FR-6.2, FR-6.3: one reaction per member per activity. Giving another reaction changes it.
 * Only another member's existing activity can be cheered; the activity itself is never touched.
 */
export async function giveCheer(
  deps: FeedDeps,
  member: SessionUser,
  activityId: unknown,
  reaction: unknown,
): Promise<CheerResult> {
  if (!isReactionKey(reaction)) return { status: "invalid" };
  if (!isActivityId(activityId)) return { status: "not_found" };
  try {
    const activity = await deps.store.getFeedActivity(activityId);
    if (!activity) return { status: "not_found" };
    if (activity.user_id === member.id) return { status: "own_activity" };
    const { created } = await deps.store.setCheer(member.id, activityId, reaction);
    return { status: "saved", change: created ? "created" : "changed" };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-6.3: take back the member's own reaction. Removing one that is not there is not an error. */
export async function takeBackCheer(
  deps: FeedDeps,
  member: SessionUser,
  activityId: unknown,
): Promise<CheerResult> {
  if (!isActivityId(activityId)) return { status: "not_found" };
  try {
    await deps.store.removeCheer(member.id, activityId);
    return { status: "removed" };
  } catch {
    return { status: "unavailable" };
  }
}
