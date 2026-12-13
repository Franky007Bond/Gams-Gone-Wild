// Badge rules (REQ-012; FR-5.1-FR-5.13). Pure functions with no React, Next.js, or vendor types
// (DR-2, DR-5). The catalogue rows are editable content (FR-12.6): each row names one criterion
// kind from the fixed set below plus a threshold, and `toBadgeDefinition` only accepts rows whose
// values are valid and in range (AC-05). The launch values themselves live in the seed files
// (REQ-017); nothing here hard-codes a badge name or threshold.
import { ACTIVITY_TYPES } from "./activity-types";
import type { BadgeCatalogueRow } from "./records";
import { addDays, summarizeLoad, weekLoad, weekStart, type TrainingSession } from "./training";

export const BADGE_FAMILIES = [
  "consistency",
  "climbing",
  "distance_time",
  "variety",
  "one_off",
  "group",
] as const;
export type BadgeFamily = (typeof BADGE_FAMILIES)[number];

/** FR-5.7: a streak week needs at least this many sessions (Habit Hiker, Summit Habit, ...). */
export const STREAK_MIN_SESSIONS = 2;
/** FR-5.13 Smart Rester: the week also needs at least this many days without a session. */
export const REST_MIN_DAYS = 2;
/**
 * FR-5.13 Comeback Kid: a lighter week has at most this share of the very-high week's load. The
 * "very high" side is the strong trend hint of FR-4.9 (more than 50% above the four-week average).
 */
export const COMEBACK_MAX_SHARE_PERCENT = 50;

interface KindSpec {
  scope: "member" | "group";
  /** Null: the criterion needs no threshold and ignores any stored value. */
  threshold: { max: number; integer: boolean } | null;
}

const count = (max: number): KindSpec["threshold"] => ({ max, integer: true });
const amount = (max: number): KindSpec["threshold"] => ({ max, integer: false });

/** The closed set of criteria a catalogue row may name. Anything else is ignored. */
const KINDS = {
  // Consistency (FR-5.7)
  sessions_total: { scope: "member", threshold: count(100_000) },
  sessions_in_week: { scope: "member", threshold: count(50) },
  weekly_streak: { scope: "member", threshold: count(520) },
  welcome_back: { scope: "member", threshold: count(3650) },
  // Climbing, distance, time (FR-5.8, FR-5.9)
  ascent_total: { scope: "member", threshold: amount(1_000_000) },
  distance_total: { scope: "member", threshold: amount(1_000_000) },
  hours_total: { scope: "member", threshold: amount(100_000) },
  // Variety (FR-5.10)
  activity_types: { scope: "member", threshold: count(ACTIVITY_TYPES.length) },
  // One-offs (FR-5.11)
  first_import: { scope: "member", threshold: null },
  weekend_week: { scope: "member", threshold: null },
  smart_rest: { scope: "member", threshold: count(7 - REST_MIN_DAYS) },
  cheers_given: { scope: "member", threshold: count(100_000) },
  favorites_saved: { scope: "member", threshold: count(100_000) },
  suggestion_approved: { scope: "member", threshold: count(100_000) },
  comeback: { scope: "member", threshold: null },
  // Group (FR-5.12)
  group_ascent_total: { scope: "group", threshold: amount(10_000_000) },
  group_hours_total: { scope: "group", threshold: amount(1_000_000) },
  everyone_active: { scope: "group", threshold: null },
  challenge_completed: { scope: "group", threshold: null },
} as const satisfies Record<string, KindSpec>;

export type CriterionKind = keyof typeof KINDS;
export const CRITERION_KINDS = Object.keys(KINDS) as CriterionKind[];

export function isCriterionKind(value: unknown): value is CriterionKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(KINDS, value);
}

export function isBadgeFamily(value: unknown): value is BadgeFamily {
  return typeof value === "string" && (BADGE_FAMILIES as readonly string[]).includes(value);
}

export interface BadgeDefinition {
  key: string;
  family: BadgeFamily;
  name: string;
  description: string;
  kind: CriterionKind;
  /** Null for criteria without a threshold. */
  threshold: number | null;
  sortOrder: number;
}

/**
 * AC-05: turns a catalogue row into a rule, or null when the row cannot be used: inactive,
 * unknown family or criterion, a group criterion outside the group family (or the reverse), or a
 * threshold that is missing, not a positive finite number, not whole where it must be, or above
 * the kind's maximum. An invalid row is skipped, never guessed at, and never blocks the others.
 */
export function toBadgeDefinition(row: BadgeCatalogueRow): BadgeDefinition | null {
  if (!row.active) return null;
  if (!isBadgeFamily(row.family) || !isCriterionKind(row.criterion)) return null;
  const spec: KindSpec = KINDS[row.criterion];
  if ((spec.scope === "group") !== (row.family === "group")) return null;
  if (typeof row.key !== "string" || row.key.trim() === "") return null;

  let threshold: number | null = null;
  if (spec.threshold) {
    const value = typeof row.threshold === "string" ? Number(row.threshold) : row.threshold;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
    if (value > spec.threshold.max) return null;
    if (spec.threshold.integer && !Number.isInteger(value)) return null;
    threshold = value;
  }
  return {
    key: row.key,
    family: row.family,
    name: row.name,
    description: row.description,
    kind: row.criterion,
    threshold,
    sortOrder: row.sort_order,
  };
}

/** The valid, active rules of a catalogue, in display order. */
export function readCatalogue(rows: readonly BadgeCatalogueRow[]): BadgeDefinition[] {
  const rules: BadgeDefinition[] = [];
  for (const row of rows) {
    const rule = toBadgeDefinition(row);
    if (rule) rules.push(rule);
  }
  return rules.sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
}

// ---------------------------------------------------------------------------------------------
// Member facts and measures
// ---------------------------------------------------------------------------------------------

export type BadgeSession = TrainingSession & { imported: boolean };

/** Everything the member criteria read. Counts come from the member's own rows only. */
export interface MemberFacts {
  sessions: readonly BadgeSession[];
  /** The server's current date; weeks that have not ended yet are not final (FR-5.13). */
  today: string;
  cheersGiven: number;
  favoritesSaved: number;
  approvedSuggestions: number;
}

function sessionsByWeek(sessions: readonly BadgeSession[]): Map<string, BadgeSession[]> {
  const weeks = new Map<string, BadgeSession[]>();
  for (const session of sessions) {
    const start = weekStart(session.date);
    const list = weeks.get(start);
    if (list) list.push(session);
    else weeks.set(start, [session]);
  }
  return weeks;
}

function weekDiff(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** FR-5.7: the most sessions in any one Monday-Sunday week. */
function bestWeekSessions(sessions: readonly BadgeSession[]): number {
  let best = 0;
  for (const list of sessionsByWeek(sessions).values()) best = Math.max(best, list.length);
  return best;
}

/**
 * FR-5.7: the longest run of consecutive weeks with at least two sessions each. Earned badges are
 * permanent, so a run that ended long ago still counts. The current week counts once it has two.
 */
function longestStreak(sessions: readonly BadgeSession[]): number {
  const qualifying = [...sessionsByWeek(sessions)]
    .filter(([, list]) => list.length >= STREAK_MIN_SESSIONS)
    .map(([start]) => start)
    .sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const start of qualifying) {
    run = previous !== null && weekDiff(previous, start) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = start;
  }
  return best;
}

/**
 * FR-5.7: the longest stretch, in days, between two consecutive session dates. A session after
 * such a break is the Welcome Back session. PROVISIONAL reading of "a break of 14 days or more":
 * the two session dates are at least 14 days apart.
 */
function longestBreakDays(sessions: readonly BadgeSession[]): number {
  const dates = [...new Set(sessions.map((s) => s.date))].sort();
  let best = 0;
  for (let i = 1; i < dates.length; i += 1)
    best = Math.max(best, weekDiff(dates[i - 1]!, dates[i]!));
  return best;
}

function hasWeekendWeek(sessions: readonly BadgeSession[]): boolean {
  for (const [start, list] of sessionsByWeek(sessions)) {
    const saturday = addDays(start, 5);
    const sunday = addDays(start, 6);
    if (list.some((s) => s.date === saturday) && list.some((s) => s.date === sunday)) return true;
  }
  return false;
}

/**
 * FR-5.13 Smart Rester: the most sessions in a finished week that also had at least two days
 * without a session. Only finished weeks count, because a running week can still fill up.
 */
function bestRestedWeek(sessions: readonly BadgeSession[], today: string): number {
  let best = 0;
  for (const [start, list] of sessionsByWeek(sessions)) {
    if (addDays(start, 6) >= today) continue;
    const days = new Set(list.map((s) => s.date)).size;
    if (7 - days >= REST_MIN_DAYS) best = Math.max(best, list.length);
  }
  return best;
}

/**
 * FR-5.13 Comeback Kid: a finished week after a very-high-load week (strong trend hint, FR-4.9)
 * whose load is at most half of that week's. PROVISIONAL: "a week" is read as the week right
 * after the very-high one.
 */
function hasComeback(sessions: readonly BadgeSession[], today: string): boolean {
  const currentStart = weekStart(today);
  for (const start of sessionsByWeek(sessions).keys()) {
    const next = addDays(start, 7);
    if (next >= currentStart) continue;
    if (summarizeLoad(sessions, start).trend !== "strong") continue;
    const high = weekLoad(sessions, start);
    if (weekLoad(sessions, next) * 100 <= high * COMEBACK_MAX_SHARE_PERCENT) return true;
  }
  return false;
}

/** The distinct activity types logged. */
function typeCount(sessions: readonly BadgeSession[]): number {
  return new Set(sessions.map((s) => s.type)).size;
}

const sum = (sessions: readonly BadgeSession[], pick: (s: BadgeSession) => number) =>
  sessions.reduce((total, s) => total + pick(s), 0);

/**
 * How far the member is on a criterion, in the unit of its threshold. Boolean criteria measure 1
 * (true) or 0. This is the single place the criteria are defined: awarding and teasers both read it.
 */
export function measureMember(kind: CriterionKind, facts: MemberFacts): number {
  const { sessions, today } = facts;
  switch (kind) {
    case "sessions_total":
      return sessions.length;
    case "sessions_in_week":
      return bestWeekSessions(sessions);
    case "weekly_streak":
      return longestStreak(sessions);
    case "welcome_back":
      return longestBreakDays(sessions);
    case "ascent_total":
      return sum(sessions, (s) => s.elevationGainM ?? 0);
    case "distance_total":
      return sum(sessions, (s) => s.distanceKm ?? 0);
    case "hours_total":
      return sum(sessions, (s) => s.durationMinutes) / 60;
    case "activity_types":
      return typeCount(sessions);
    case "first_import":
      return sessions.some((s) => s.imported) ? 1 : 0;
    case "weekend_week":
      return hasWeekendWeek(sessions) ? 1 : 0;
    case "smart_rest":
      return bestRestedWeek(sessions, today);
    case "cheers_given":
      return facts.cheersGiven;
    case "favorites_saved":
      return facts.favoritesSaved;
    case "suggestion_approved":
      return facts.approvedSuggestions;
    case "comeback":
      return hasComeback(sessions, today) ? 1 : 0;
    default:
      return 0;
  }
}

/** FR-5.12: group-wide numbers. Totals include only-totals activities (FR-6.8). */
export interface GroupFacts {
  ascentM: number;
  minutes: number;
  /** A week in which every current member logged a session. */
  everyoneActive: boolean;
  /** Some group challenge has reached its target. */
  challengeCompleted: boolean;
}

export function measureGroup(kind: CriterionKind, facts: GroupFacts): number {
  switch (kind) {
    case "group_ascent_total":
      return facts.ascentM;
    case "group_hours_total":
      return facts.minutes / 60;
    case "everyone_active":
      return facts.everyoneActive ? 1 : 0;
    case "challenge_completed":
      return facts.challengeCompleted ? 1 : 0;
    default:
      return 0;
  }
}

/**
 * FR-5.12: whether, in some week, every current member logged at least one session. With no
 * members it is false. PROVISIONAL: "current member" is read as the members who exist now, in any
 * week of history.
 */
export function everyoneActiveInSomeWeek(
  memberIds: readonly string[],
  activities: readonly { userId: string; date: string }[],
): boolean {
  if (memberIds.length === 0) return false;
  const members = new Set(memberIds);
  const byWeek = new Map<string, Set<string>>();
  for (const { userId, date } of activities) {
    if (!members.has(userId)) continue;
    const start = weekStart(date);
    const active = byWeek.get(start);
    if (active) active.add(userId);
    else byWeek.set(start, new Set([userId]));
  }
  for (const active of byWeek.values()) if (active.size === members.size) return true;
  return false;
}

function reached(rule: BadgeDefinition, value: number): boolean {
  return value >= (rule.threshold ?? 1);
}

/** FR-5.1, FR-5.2: the keys of every member badge whose criterion is true. */
export function earnedMemberKeys(rules: readonly BadgeDefinition[], facts: MemberFacts): string[] {
  return rules
    .filter((rule) => rule.family !== "group")
    .filter((rule) => reached(rule, measureMember(rule.kind, facts)))
    .map((rule) => rule.key);
}

/** FR-5.12: the keys of every group badge whose criterion is true. */
export function earnedGroupKeys(rules: readonly BadgeDefinition[], facts: GroupFacts): string[] {
  return rules
    .filter((rule) => rule.family === "group")
    .filter((rule) => reached(rule, measureGroup(rule.kind, facts)))
    .map((rule) => rule.key);
}

// ---------------------------------------------------------------------------------------------
// Read models (SC-003)
// ---------------------------------------------------------------------------------------------

export interface EarnedBadgeView {
  key: string;
  name: string;
  description: string;
  family: BadgeFamily;
  earnedAt: string;
}

export interface BadgeTeaserView {
  key: string;
  name: string;
  description: string;
  family: BadgeFamily;
  /** Null for criteria that are done or not (no number to show). */
  progress: { current: number; target: number } | null;
}

export interface BadgeShelfView {
  earned: EarnedBadgeView[];
  teasers: BadgeTeaserView[];
}

export interface GroupBadgeView {
  key: string;
  name: string;
  description: string;
  earnedAt: string;
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * FR-5.5: the member's earned badges, newest first, and a teaser for the next badge of each
 * criterion that still has one (the unearned badge with the lowest threshold). The shelf is built
 * from the member's own data only; no other member appears in it.
 */
export function buildShelf(
  rules: readonly BadgeDefinition[],
  earned: ReadonlyMap<string, string>,
  facts: MemberFacts,
): BadgeShelfView {
  const memberRules = rules.filter((rule) => rule.family !== "group");
  const earnedViews: EarnedBadgeView[] = [];
  for (const rule of memberRules) {
    const earnedAt = earned.get(rule.key);
    if (earnedAt !== undefined) {
      earnedViews.push({
        key: rule.key,
        name: rule.name,
        description: rule.description,
        family: rule.family,
        earnedAt,
      });
    }
  }
  earnedViews.sort((a, b) => b.earnedAt.localeCompare(a.earnedAt) || a.key.localeCompare(b.key));

  const nextByKind = new Map<CriterionKind, BadgeDefinition>();
  for (const rule of memberRules) {
    if (earned.has(rule.key)) continue;
    const current = nextByKind.get(rule.kind);
    if (!current || (rule.threshold ?? 0) < (current.threshold ?? 0))
      nextByKind.set(rule.kind, rule);
  }
  const teasers: BadgeTeaserView[] = [...nextByKind.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key))
    .map((rule) => ({
      key: rule.key,
      name: rule.name,
      description: rule.description,
      family: rule.family,
      progress:
        rule.threshold === null
          ? null
          : {
              current: roundOne(Math.min(measureMember(rule.kind, facts), rule.threshold)),
              target: rule.threshold,
            },
    }));
  return { earned: earnedViews, teasers };
}

/** FR-5.6: the group badges for the home screen, newest first. */
export function buildGroupBadges(
  rules: readonly BadgeDefinition[],
  earned: ReadonlyMap<string, string>,
): GroupBadgeView[] {
  const views: GroupBadgeView[] = [];
  for (const rule of rules) {
    const earnedAt = earned.get(rule.key);
    if (rule.family === "group" && earnedAt !== undefined) {
      views.push({ key: rule.key, name: rule.name, description: rule.description, earnedAt });
    }
  }
  return views.sort((a, b) => b.earnedAt.localeCompare(a.earnedAt) || a.key.localeCompare(b.key));
}
