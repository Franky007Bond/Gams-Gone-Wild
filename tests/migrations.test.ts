import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTIVITY_TYPES } from "@/domain/activity-types";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { SEED_TABLES } from "@/domain/seed";

const dir = join(process.cwd(), "supabase", "migrations");
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const sql = files.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
const sqlNoComments = sql.replace(/--.*$/gm, "");

const tables = [...sqlNoComments.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]!);

function tableBlock(name: string): string {
  const start = sqlNoComments.indexOf(`create table public.${name} (`);
  expect(start, `table ${name} not found`).toBeGreaterThanOrEqual(0);
  const end = sqlNoComments.indexOf("\n);", start);
  return sqlNoComments.slice(start, end);
}

describe("REQ-006 migrations (static checks, no database needed)", () => {
  it("AC-01 every specified entity has a table", () => {
    const required = [
      "group_settings",
      "organizers",
      "profiles",
      "member_settings",
      "activities",
      "cheers",
      "weekly_goals",
      "group_challenges",
      "badge_catalogue",
      "user_badges",
      "group_badges",
      "motivation_items",
      "favorites",
      "resources",
      "content_flags",
      "astro_lines",
      "analytics_events",
      "recap_sent",
    ];
    expect([...tables].sort()).toEqual([...required].sort());
  });

  it("AC-01 every table enables row-level security", () => {
    for (const table of tables) {
      expect(sqlNoComments, `RLS missing on ${table}`).toMatch(
        new RegExp(`alter table public\\.${table} enable row level security`),
      );
    }
  });

  it("AC-01 the anonymous role is never granted anything (deny by default, SC-001)", () => {
    const grants = sqlNoComments.split(";").filter((s) => /^\s*grant\b/i.test(s));
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) expect(grant).not.toMatch(/\bto\b[^;]*\banon\b/i);
    expect(sqlNoComments).not.toMatch(/create policy[^;]*\bto\s+(anon|public)\b/i);
  });

  it("AC-01 every security-definer function pins an empty search_path", () => {
    const functions = sqlNoComments.split(/create (?:or replace )?function/i).slice(1);
    const definers = functions.filter((f) => /security definer/i.test(f));
    expect(definers.length).toBeGreaterThan(0);
    for (const fn of definers) expect(fn).toMatch(/set search_path = ''/);
  });

  it("AC-01 activity types and analytics events match the domain constants", () => {
    const activities = tableBlock("activities");
    for (const type of ACTIVITY_TYPES) expect(activities).toContain(`'${type}'`);
    expect(
      activities.match(
        /'(?:hiking_walking|running|cycling|stair_vertical|strength|mobility_yoga|other)'/g,
      ),
    ).toHaveLength(ACTIVITY_TYPES.length);
    const events = tableBlock("analytics_events");
    for (const name of ANALYTICS_EVENT_NAMES) expect(events).toContain(`'${name}'`);
    const listed = events.match(/event_name in \(([^)]*)\)/s)?.[1]?.match(/'[a-z_]+'/g) ?? [];
    expect(listed).toHaveLength(ANALYTICS_EVENT_NAMES.length);
  });

  it("AC-01 effort is limited to 1-10 and ranges are non-negative where specified", () => {
    const activities = tableBlock("activities");
    expect(activities).toMatch(/effort smallint check \(effort between 1 and 10\)/);
    expect(activities).toMatch(/distance_km numeric\(6, 1\) check \(distance_km >= 0\)/);
    expect(activities).toMatch(/elevation_gain_m integer check \(elevation_gain_m >= 0\)/);
  });

  it("AC-02 every seedable table has the unique conflict column the seed contract relies on", () => {
    for (const [table, { conflictColumn }] of Object.entries(SEED_TABLES)) {
      const block = tableBlock(table);
      const unique = new RegExp(`\\b${conflictColumn}\\b[^,\\n]*(unique|primary key)`);
      expect(block, `${table}.${conflictColumn} must be unique`).toMatch(unique);
    }
  });

  it("AC-04 the analytics counter holds only event name, day, and count (SC-006)", () => {
    const block = tableBlock("analytics_events");
    const columns = block
      .split("\n")
      .slice(1)
      .map((l) => l.trim())
      .filter((l) => /^[a-z_]+ (text|date|bigint)\b/.test(l))
      .map((l) => l.split(" ")[0]);
    // Exactly these columns: no identity, cookie, health, or per-person column can exist.
    expect(columns).toEqual(["event_name", "day", "count"]);
  });

  it("AC-04 only the service role may count events", () => {
    expect(sqlNoComments).toMatch(
      /revoke all on function public\.record_event\(text\) from public, anon, authenticated/,
    );
    expect(sqlNoComments).toMatch(
      /grant execute on function public\.record_event\(text\) to service_role/,
    );
    expect(sqlNoComments).not.toMatch(/grant (insert|update|delete)[^;]*analytics_events/i);
  });

  it("SC-006 recap_sent has no client grants or policies", () => {
    expect(sqlNoComments).not.toMatch(/grant [^;]* on public\.recap_sent/i);
    expect(sqlNoComments).not.toMatch(/create policy \w+ on public\.recap_sent/i);
  });

  it("REQ-010 group averages are defined by a function that returns no member and has no anon access", () => {
    const start = sqlNoComments.indexOf("create function public.group_weekly_averages");
    expect(start).toBeGreaterThanOrEqual(0);
    const fn = sqlNoComments.slice(start, sqlNoComments.indexOf("$$;", start));
    // Output columns: the week and four averages. No user or member identity can be returned.
    const returns = fn.slice(fn.indexOf("returns table"), fn.indexOf("language"));
    expect(returns).not.toMatch(/user|member|name/i);
    expect(returns).toMatch(/week_start date/);
    // Only the caller's own switch opens it, and weeks with fewer than 3 members stay hidden.
    expect(fn).toMatch(/s\.group_comparison/);
    expect(fn).toMatch(/having count\(\*\) >= 3/);
    expect(sqlNoComments).toMatch(
      /revoke all on function public\.group_weekly_averages\(date, date\) from public, anon/,
    );
  });

  it("REQ-011 goals remember the announced milestone per week, within the allowed levels, and stay owner-only", () => {
    // The first `alter table public.weekly_goals` is the RLS switch; find the column change.
    const column = sqlNoComments.indexOf("add column milestone_week");
    expect(column).toBeGreaterThanOrEqual(0);
    const start = sqlNoComments.lastIndexOf("alter table public.weekly_goals", column);
    expect(start).toBeGreaterThanOrEqual(0);
    const change = sqlNoComments.slice(start, sqlNoComments.indexOf(";", start));
    expect(change).toMatch(/add column milestone_week date/);
    expect(change).toMatch(
      /add column milestone_level smallint not null default 0 check \(milestone_level between 0 and 3\)/,
    );
    // Goals stay private: own-row policies only, never a select-all policy, and no anon access.
    expect(sqlNoComments).not.toMatch(
      /create policy \w+ on public\.weekly_goals[^;]*using \(true\)/,
    );
    expect(sqlNoComments).toMatch(/weekly_goals_select_own on public\.weekly_goals/);
    expect(tableBlock("weekly_goals")).toMatch(/unique \(user_id, metric\)/);
    expect(tableBlock("weekly_goals")).toMatch(
      /metric in \('hours', 'ascent', 'distance', 'sessions'\)/,
    );
  });

  it("REQ-012 challenge progress returns group totals only and has no anon access", () => {
    const start = sqlNoComments.indexOf("create function public.group_challenge_progress");
    expect(start).toBeGreaterThanOrEqual(0);
    const fn = sqlNoComments.slice(start, sqlNoComments.indexOf("$$;", start));
    const returns = fn.slice(fn.indexOf("returns table"), fn.indexOf("language"));
    // Output columns: four group totals. No user or member identity can be returned.
    expect(returns).not.toMatch(/user|member|name/i);
    expect(returns).toMatch(/sessions bigint/);
    expect(returns).toMatch(/ascent_m bigint/);
    expect(sqlNoComments).toMatch(
      /revoke all on function public\.group_challenge_progress\(uuid\) from public, anon/,
    );
  });

  it("REQ-012 replacing the challenge is one Organizer-checked function that runs as the caller", () => {
    const start = sqlNoComments.indexOf("create function public.start_group_challenge");
    expect(start).toBeGreaterThanOrEqual(0);
    const fn = sqlNoComments.slice(start, sqlNoComments.indexOf("$$;", start));
    expect(fn).toMatch(/security invoker/);
    expect(fn).toMatch(/private\.is_organizer\(\)/);
    // Ends the active challenge, then inserts, inside the one function (one transaction).
    expect(fn.indexOf("status = 'ended'")).toBeGreaterThan(0);
    expect(fn.indexOf("insert into public.group_challenges")).toBeGreaterThan(
      fn.indexOf("status = 'ended'"),
    );
    expect(sqlNoComments).toMatch(
      /revoke all on function public\.start_group_challenge\(text, numeric, date, date\) from public, anon/,
    );
  });

  it("REQ-016 group health is Organizer-only, returns whole-group numbers, and has no anon access", () => {
    const start = sqlNoComments.indexOf("create function public.group_health");
    expect(start).toBeGreaterThanOrEqual(0);
    const fn = sqlNoComments.slice(start, sqlNoComments.indexOf("$$;", start));
    const returns = fn.slice(fn.indexOf("returns table"), fn.indexOf("language"));
    // Output columns: counts only. No user, name, or other member identity can be returned.
    expect(returns).not.toMatch(/user|name|email|id\b/i);
    expect(returns).toMatch(/inactive integer/);
    expect(fn).toMatch(/security definer/);
    // Refuses a caller who is not an Organizer before reading any activity.
    expect(fn.indexOf("private.is_organizer()")).toBeGreaterThan(0);
    expect(fn.indexOf("private.is_organizer()")).toBeLessThan(fn.indexOf("public.activities"));
    expect(sqlNoComments).toMatch(
      /revoke all on function public\.group_health\(date, date, date\) from public, anon/,
    );
  });

  it("badge celebration: seen_at exists, old badges start as seen, and members cannot write it", () => {
    expect(sqlNoComments).toMatch(/alter table public\.user_badges add column seen_at timestamptz/);
    expect(sqlNoComments).toMatch(/update public\.user_badges set seen_at = now\(\)/);
    expect(sqlNoComments).not.toMatch(/grant (insert|update|delete)[^;]*public\.user_badges/i);
  });

  it("SC-004 the service-role key is never exposed under a NEXT_PUBLIC_ name", () => {
    const envExample = readFileSync(join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).not.toMatch(/NEXT_PUBLIC_\w*(SERVICE|SECRET)/i);
  });
});
