import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { text } from "@/ui/text";

// REQ-019 tests that look at how the analytics boundary is built: one server-side door for
// counting, nothing but the event name behind it, no cookie or identity anywhere near it, an
// Organizer check before any figure is read, and no service-role client on the read path.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const code = (path: string) =>
  read(path)
    .replace(/\/\/.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");

const NEGATIVE =
  /\b(miss(ed|es)?|fail(ed|s|ure)?|behind|short|lazy|slack(er|ing)?|disappoint\w*|guilt\w*|shame\w*|ashamed|should(n't| have)?|must|lose|lost|loser|worse|poor|bad|only)\b/i;
const RANKING =
  /\b(leaderboard|rank(ed|ing|s)?|top\s?\d*|best|winner|loser|beat|streak|workout)\b/i;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

const ANALYTICS_SERVER_FILES = [
  "src/domain/usage.ts",
  "src/server/analytics/events.ts",
  "src/server/analytics/service.ts",
  "src/server/analytics/commands.ts",
  "src/server/adapters/supabase-usage.ts",
  "src/server/adapters/supabase-events.ts",
];

describe("REQ-019 SC-006 one door for counting, with the name and nothing else", () => {
  it("AC-02 the counter function and its adapter take an event name and nothing else", () => {
    const adapter = code("src/server/adapters/supabase-events.ts");
    expect(adapter).toMatch(/rpc\("record_event", \{\s*p_event_name: eventName,\s*\}\)/);
    expect(adapter).not.toMatch(/user|member|cookie|header|session|ip\b|health/i);
    const sql = read("supabase/migrations/20261212000002_rls.sql");
    expect(sql).toMatch(/create function public\.record_event\(p_event_name text\)/);
  });

  it("AC-02 the browser's Server Action forwards the whole report to the boundary unread", () => {
    const action = code("src/app/(app)/actions.ts");
    expect(action).toMatch(/export async function reportEventAction\(report: unknown\)/);
    expect(action).toMatch(/await reportBrowserEvent\(report\);/);
    // It does not pick fields out of the report: parsing belongs to the domain.
    expect(action).not.toMatch(/report\.|report\[/);
  });

  it("AC-02 the page-view tracker sends the event name and not the address, member, or title", () => {
    const tracker = code("src/ui/analytics/PageViewTracker.tsx");
    expect(tracker).toMatch(/report\(\{ event: "page_view" \}\)/);
    expect(tracker).not.toMatch(
      /document\.|window\.|location|referrer|title|cookie|localStorage|sessionStorage|fetch\(/,
    );
  });

  it("AC-02 only the event boundary imports the counter adapter, and the UI imports no server code", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
          walk(path);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
          const source = read(path);
          const importsCounter = /supabase-events/.test(source);
          const allowed =
            path === "src/server/analytics/events.ts" || path.endsWith("supabase-events.ts");
          if (importsCounter && !allowed) offenders.push(path);
          // Counting is a server job: no UI file reaches the boundary (DR-1).
          if (path.startsWith("src/ui/") && /@\/server\/analytics/.test(source))
            offenders.push(path);
        }
      }
    };
    for (const dir of ["src/app", "src/server", "src/ui", "src/domain", "src/import"]) walk(dir);
    expect(offenders).toEqual([]);
  });

  it("AC-01 every server-counted event is counted after the thing it counts, by name only", () => {
    const calls = (file: string) => code(file).match(/recordEvent\("[a-z_]+"\)/g) ?? [];
    expect(calls("src/server/activities/commands.ts")).toEqual([
      'recordEvent("activity_saved_manual")',
      'recordEvent("activity_saved_import")',
    ]);
    expect(calls("src/app/(app)/log/page.tsx")).toEqual(['recordEvent("activity_log_started")']);
    expect(calls("src/app/(app)/badges/page.tsx")).toEqual(['recordEvent("badge_shelf_opened")']);
    expect(calls("src/server/resources/commands.ts")).toEqual(['recordEvent("resource_opened")']);
    // A save is counted only when it succeeded.
    const activities = code("src/server/activities/commands.ts");
    expect(activities).toMatch(
      /if \(result\.status === "saved"\) await recordEvent\("activity_saved_manual"\)/,
    );
    expect(activities).toMatch(
      /if \(result\.status === "saved"\) await recordEvent\("activity_saved_import"\)/,
    );
  });

  it("AC-02 no analytics cookie is set anywhere on the analytics path", () => {
    for (const file of ANALYTICS_SERVER_FILES) {
      expect(code(file), file).not.toMatch(
        /cookies\(\)\.set|\.set\(\s*["'`]|Set-Cookie|document\.cookie/,
      );
    }
    expect(read("src/ui/analytics/PageViewTracker.tsx")).not.toMatch(/document\.cookie/);
  });

  it("AC-02 no third-party analytics service is referenced", () => {
    for (const file of [...ANALYTICS_SERVER_FILES, "src/ui/analytics/PageViewTracker.tsx"]) {
      expect(code(file), file).not.toMatch(
        /plausible|vercel\/analytics|google-analytics|gtag|segment|posthog|umami/i,
      );
    }
  });
});

describe("REQ-019 SC-001 SC-003 SC-004 the dashboard is Organizer-only and shaped on the server", () => {
  it("AC-04 the dashboard command verifies the member, and the service checks the role first", () => {
    const commands = code("src/server/analytics/commands.ts");
    expect(commands).toMatch(
      /export async function readUsageAnalyticsView[\s\S]*await requireMember\(\);/,
    );
    expect(commands).toMatch(
      /export async function reportBrowserEvent[\s\S]*await getCurrentMember\(\);/,
    );
    // The member id and the role are only ever taken from the verified session.
    expect(commands).not.toMatch(/formData|searchParams|headers\(\)/);

    const service = code("src/server/analytics/service.ts");
    const body = service.slice(service.indexOf("export async function readUsageAnalytics"));
    expect(body).toMatch(/isOrganizer\(member\.id\)/);
    expect(body.indexOf("deps.store."), "role check first").toBe(
      body.indexOf("deps.store.isOrganizer("),
    );
  });

  it("AC-04 a signed-out request cannot move the numbers", () => {
    const commands = code("src/server/analytics/commands.ts");
    const start = commands.indexOf("export async function reportBrowserEvent");
    const body = commands.slice(
      start,
      commands.indexOf("export async function readUsageAnalyticsView"),
    );
    expect(body).toMatch(/if \(!member\) return;/);
    expect(body.indexOf("getCurrentMember")).toBeLessThan(body.indexOf("recordBrowserEvent"));
  });

  it("SC-004 the read adapter uses no service-role client, and the browser never sees one", () => {
    expect(code("src/server/adapters/supabase-usage.ts")).not.toMatch(
      /createAdminClient|supabase-admin|SERVICE_ROLE/,
    );
    for (const file of [
      "src/ui/organizer/UsageTable.tsx",
      "src/ui/analytics/PageViewTracker.tsx",
      "src/app/(app)/organizer/analytics/page.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/supabase-admin|supabase-usage|SERVICE_ROLE/);
    }
  });

  it("SC-003 the adapter reads the totals function, with explicit named columns", () => {
    const adapter = code("src/server/adapters/supabase-usage.ts");
    expect(adapter).toMatch(/rpc\("usage_analytics"/);
    expect(adapter).not.toMatch(/select\("\*"\)|select\(\)/);
    // The totals read touches no member column: only the role check above it names the user.
    const totals = adapter.slice(adapter.indexOf("async usageTotals("));
    expect(totals).not.toMatch(/display_name|user_id|profiles|email|avatar/);
  });

  it("the page and table receive the view, never rows, and make no network call of their own", () => {
    for (const file of [
      "src/ui/organizer/UsageTable.tsx",
      "src/app/(app)/organizer/analytics/page.tsx",
    ]) {
      expect(code(file), file).not.toMatch(
        /UsageRow|usageTotals|dangerouslySetInnerHTML|innerHTML|\bfetch\s*\(|userId|user_id|displayName/,
      );
    }
  });

  it("the Organizer page links to the dashboard", () => {
    expect(read("src/app/(app)/organizer/page.tsx")).toMatch(
      /href: "\/organizer\/analytics", label: t\.tools\.analytics/,
    );
  });
});

describe("REQ-019 database function", () => {
  const sql = read("supabase/migrations/20261218000001_usage_analytics.sql").replace(/--.*$/gm, "");

  it("SC-001 checks the Organizer role itself, before it reads the counter", () => {
    expect(sql).toMatch(/security definer/);
    expect(sql).toMatch(/set search_path = ''/);
    expect(sql.indexOf("private.is_organizer()")).toBeGreaterThan(-1);
    expect(sql.indexOf("private.is_organizer()")).toBeLessThan(
      sql.indexOf("public.analytics_events"),
    );
  });

  it("SC-006 returns an event name and three totals, and reads no other table", () => {
    expect(sql).toMatch(
      /returns table \(\s*event text,\s*this_week bigint,\s*last_30_days bigint,\s*total bigint\s*\)/,
    );
    expect(
      sql
        .match(/public\.[a-z_]+/g)
        ?.filter((t) => t !== "public.usage_analytics" && t !== "public.analytics_events"),
    ).toEqual([]);
    expect(sql).not.toMatch(/user_id|profiles|activities/);
  });

  it("SC-001 is not callable by the anonymous role", () => {
    expect(sql).toMatch(
      /revoke all on function public\.usage_analytics\(date, date\) from public, anon/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.usage_analytics\(date, date\) to authenticated, service_role/,
    );
  });
});

describe("REQ-019 content and tone", () => {
  it("no usage-analytics text is negative, shaming, or ranking language", () => {
    const all = strings(text.usageAnalytics);
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter((line) => NEGATIVE.test(line) || RANKING.test(line))).toEqual([]);
  });

  it("has a label for every counted event", () => {
    expect(Object.keys(text.usageAnalytics.events).sort()).toEqual(
      [
        "activity_log_started",
        "activity_saved_import",
        "activity_saved_manual",
        "badge_shelf_opened",
        "favorite_saved",
        "import_error",
        "mood_picker_used",
        "motivation_used",
        "page_view",
        "resource_opened",
        "weekly_email_opt_in",
      ].sort(),
    );
  });
});
