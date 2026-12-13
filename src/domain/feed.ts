// Group feed, cheers, totals, and highlights (REQ-013; FR-6.1-FR-6.8; SC-001, SC-003, SC-010).
// Pure functions: no React, Next.js, or vendor imports (DR-2). The database views already mask
// only-totals activities; the mappers hide them again, and nothing here ranks members.
import type { CheerRow, FeedActivityRow, GroupWeekRow, ProfileRow } from "./records";
import { toFeedActivityView, toMemberProfileView } from "./mappers";
import { addDays } from "./training";
import type { FeedActivityView, GroupTotalsView, MemberProfileView } from "./views";

/**
 * The Astro-themed reactions (FR-6.2): a fist-bump, a high-five, and a flexed arm
 * (_docs/Project-Notes.md 3.6). PROVISIONAL: the specification names these as examples only, so
 * the set may change; the keys are what is stored in public.cheers.reaction.
 */
export const REACTION_KEYS = ["fist_bump", "high_five", "flex"] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];

export function isReactionKey(value: unknown): value is ReactionKey {
  return typeof value === "string" && (REACTION_KEYS as readonly string[]).includes(value);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isActivityId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** How many entries the feed shows. PROVISIONAL: the specification gives no page size. */
export const FEED_LIMIT = 50;
/** How many entries the home screen shows (FR-6.1 "recent activities"). PROVISIONAL. */
export const HOME_FEED_LIMIT = 3;

/**
 * A week is offered to the highlights only when at least this many members were active in it, so a
 * highlight can never be read back to one or two individuals (SC-019 identity inference).
 * PROVISIONAL, and kept in step with the database function in
 * 20261216000001_group_weekly_highlights.sql.
 */
export const HIGHLIGHT_MIN_MEMBERS = 3;
/** "Most varied" needs at least this many different activity types in the week. PROVISIONAL. */
export const VARIED_MIN_TYPES = 2;

/** Cheers on one activity. Counts only: who gave which reaction is never sent (SC-003). */
export interface FeedCheers {
  counts: Record<ReactionKey, number>;
  total: number;
  /** The viewer's own reaction, or null. */
  mine: ReactionKey | null;
  /** False on the viewer's own activity: a member cheers other members (FR-6.2). */
  canCheer: boolean;
}

export interface FeedItemView {
  activity: FeedActivityView;
  /** Null when the member's profile could not be read; the screen shows a neutral name. */
  member: MemberProfileView | null;
  cheers: FeedCheers;
}

function emptyCounts(): Record<ReactionKey, number> {
  return { fist_bump: 0, high_five: 0, flex: 0 };
}

/** FR-6.1: newest first (activity date, then when it was logged), at most `limit` entries. */
export function sortNewestFirst(rows: readonly FeedActivityRow[]): FeedActivityRow[] {
  return [...rows].sort((a, b) => {
    if (a.activity_date !== b.activity_date) return a.activity_date < b.activity_date ? 1 : -1;
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

export function buildFeed(input: {
  rows: readonly FeedActivityRow[];
  profiles: readonly ProfileRow[];
  cheers: readonly CheerRow[];
  viewerId: string;
  limit?: number;
}): FeedItemView[] {
  const profiles = new Map(input.profiles.map((row) => [row.id, toMemberProfileView(row)]));
  const byActivity = new Map<string, CheerRow[]>();
  for (const cheer of input.cheers) {
    const list = byActivity.get(cheer.activity_id) ?? [];
    list.push(cheer);
    byActivity.set(cheer.activity_id, list);
  }
  return sortNewestFirst(input.rows)
    .slice(0, input.limit ?? FEED_LIMIT)
    .map((row) => {
      const counts = emptyCounts();
      let mine: ReactionKey | null = null;
      let total = 0;
      for (const cheer of byActivity.get(row.id) ?? []) {
        if (!isReactionKey(cheer.reaction)) continue;
        counts[cheer.reaction] += 1;
        total += 1;
        if (cheer.user_id === input.viewerId) mine = cheer.reaction;
      }
      return {
        activity: toFeedActivityView(row, input.viewerId),
        member: profiles.get(row.user_id) ?? null,
        cheers: { counts, total, mine, canCheer: row.user_id !== input.viewerId },
      };
    });
}

/** A week (Monday) the group did something notable together. Never names a member. */
export interface VariedWeek {
  weekStart: string;
  types: number;
}

export interface ComebackWeek {
  weekStart: string;
  /** How many more minutes the group trained than in the lighter week before. */
  extraMinutes: number;
}

export interface HighlightsView {
  mostVariedWeek: VariedWeek | null;
  biggestComeback: ComebackWeek | null;
}

interface Week {
  weekStart: string;
  minutes: number;
  types: number;
  members: number;
}

function toWeeks(rows: readonly GroupWeekRow[]): Week[] {
  return rows
    .map((row) => ({
      weekStart: row.week_start,
      minutes: Number(row.total_minutes),
      types: Number(row.activity_types),
      members: Number(row.active_members),
    }))
    .filter((week) => week.members >= HIGHLIGHT_MIN_MEMBERS)
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0));
}

/**
 * FR-6.5, FR-6.6: the group's most varied week and biggest comeback, when the data supports them.
 * Both are about the group as a whole, never about a person. PROVISIONAL readings (the
 * specification does not define them):
 * - most varied week: the week in which the group together logged the most different activity
 *   types, at least VARIED_MIN_TYPES; a tie goes to the latest week.
 * - biggest comeback: the largest rise in the group's training minutes in a week that follows a
 *   lighter week, which itself followed a heavier one; the three weeks must be consecutive.
 */
export function buildHighlights(rows: readonly GroupWeekRow[]): HighlightsView {
  const weeks = toWeeks(rows);

  let mostVariedWeek: VariedWeek | null = null;
  for (const week of weeks) {
    if (week.types < VARIED_MIN_TYPES) continue;
    if (mostVariedWeek === null || week.types >= mostVariedWeek.types) {
      mostVariedWeek = { weekStart: week.weekStart, types: week.types };
    }
  }

  let biggestComeback: ComebackWeek | null = null;
  for (let i = 2; i < weeks.length; i += 1) {
    const before = weeks[i - 2]!;
    const dip = weeks[i - 1]!;
    const now = weeks[i]!;
    if (addDays(before.weekStart, 7) !== dip.weekStart) continue;
    if (addDays(dip.weekStart, 7) !== now.weekStart) continue;
    if (!(dip.minutes < before.minutes && now.minutes > dip.minutes)) continue;
    const extra = now.minutes - dip.minutes;
    if (biggestComeback === null || extra >= biggestComeback.extraMinutes) {
      biggestComeback = { weekStart: now.weekStart, extraMinutes: extra };
    }
  }

  return { mostVariedWeek, biggestComeback };
}

/** FR-6.4, FR-6.8: totals count every activity, including only-totals ones. */
export interface GroupSummaryView {
  totals: GroupTotalsView;
  highlights: HighlightsView;
}
