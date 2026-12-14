import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { RESOURCE_CATEGORIES } from "@/domain/resources";
import { text } from "@/ui/text";

// REQ-015 tests that look at how the resource boundary is built: no fetch or redirect of a
// member-supplied address, no unsafe markup, an Organizer check on every content change, and no
// search words in a URL.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const SERVER_FILES = [
  "src/domain/resources.ts",
  "src/server/resources/service.ts",
  "src/server/resources/commands.ts",
  "src/server/adapters/supabase-resources.ts",
];
const UI_FILES = [
  "src/ui/resources/ResourceLibrary.tsx",
  "src/ui/resources/ResourceFields.tsx",
  "src/ui/resources/SuggestResourceForm.tsx",
  "src/ui/resources/ResourceAdminItem.tsx",
];
const PAGE_FILES = [
  "src/app/(app)/resources/page.tsx",
  "src/app/(app)/resources/actions.ts",
  "src/app/(app)/organizer/resources/page.tsx",
  "src/app/(app)/organizer/resources/actions.ts",
];

// The words the goal, feed, badge, challenge, and motivation text may not use (DESIGN.md Voice).
const NEGATIVE =
  /\b(miss(ed|es)?|fail(ed|s|ure)?|behind|short|lazy|slack(er|ing)?|disappoint\w*|guilt\w*|shame\w*|ashamed|should(n't| have)?|must|lose|lost|loser|worse|poor|bad|only)\b/i;
const RANKING =
  /\b(leaderboard|rank(ed|ing|s)?|top\s?\d*|best|winner|loser|beat|streak|workout)\b/i;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("REQ-015 content and tone", () => {
  it("AC-01 FR-8.1 names the six categories as the specification does", () => {
    expect(RESOURCE_CATEGORIES.map((key) => text.resources.categories[key])).toEqual([
      "Hiking strength",
      "Stairs and vertical training",
      "Mobility and injury prevention",
      "Endurance",
      "Dolomites route and safety information",
      "Gear",
    ]);
  });

  it("no resource text is negative, shaming, or ranking language", () => {
    const all = [...strings(text.resources), ...strings(text.resourceAdmin)];
    expect(all.length).toBeGreaterThan(60);
    expect(all.filter((line) => NEGATIVE.test(line) || RANKING.test(line))).toEqual([]);
  });

  it("FR-13.1 opening a link is an allowlisted aggregate event", () => {
    expect(ANALYTICS_EVENT_NAMES).toContain("resource_opened");
  });
});

describe("REQ-015 security tests", () => {
  it("SC-009 never fetches, follows, or redirects to a member-supplied address", () => {
    for (const file of [...SERVER_FILES, ...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(
        /\bfetch\s*\(|\bredirect\s*\(|permanentRedirect|NextResponse\.redirect|XMLHttpRequest|axios|\bhttps?\.(get|request)\b|node:(http|https|net|dns)|new URL\(.*\)\.href\b.*fetch/,
      );
    }
  });

  it("SC-009 every link to a stored address is built from a checked address", () => {
    const library = read("src/ui/resources/ResourceLibrary.tsx");
    expect(library).toMatch(/const href = parseResourceUrl\(resource\.url\)/);
    expect(library.match(/href=\{/g)).toHaveLength(1);
    // The Organizer view links `resource.href`, which the server sets from the same check.
    const admin = read("src/ui/resources/ResourceAdminItem.tsx");
    expect(admin.match(/href=\{(.*?)\}/g)).toEqual(["href={resource.href}"]);
    expect(read("src/domain/resources.ts")).toMatch(/href: parseResourceUrl\(row\.url\)/);
    // Reads and writes both go through the checker.
    const domain = read("src/domain/resources.ts");
    expect(domain.match(/parseResourceUrl\(/g)!.length).toBeGreaterThanOrEqual(5);
    expect(read("src/server/resources/service.ts")).toMatch(/toResourceView\(row\)/);
  });

  it("SC-009 external links open without leaking the opener or the referrer", () => {
    for (const file of UI_FILES) {
      const source = read(file);
      const blanks = source.match(/target="_blank"/g)?.length ?? 0;
      const safe = source.match(/rel="noopener noreferrer"/g)?.length ?? 0;
      expect(safe, file).toBe(blanks);
    }
  });

  it("SC-010 uses no raw-HTML escape hatch anywhere in the resource screens", () => {
    for (const file of [...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(
        /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|eval\(/,
      );
    }
  });

  it("SC-012 keeps search words out of addresses, history, and storage", () => {
    for (const file of [...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(
        /searchParams|URLSearchParams|useRouter|router\.(push|replace)|history\.(push|replace)State|localStorage|sessionStorage|document\.cookie/,
      );
    }
  });

  it("SC-001 every command verifies the member before it does anything", () => {
    const commands = read("src/server/resources/commands.ts");
    const functions = commands.match(/^export async function /gm)?.length ?? 0;
    const checks = commands.match(/await requireMember\(\);/g)?.length ?? 0;
    expect(functions).toBeGreaterThanOrEqual(10);
    expect(checks).toBe(functions);
    // The member id is only ever taken from the verified session, never from the form.
    expect(commands).not.toMatch(
      /formData\.get\("(userId|user_id|memberId|role|status|suggested_by)"\)/,
    );
  });

  it("SC-016 every content change checks the Organizer role in the service", () => {
    const service = read("src/server/resources/service.ts");
    for (const name of [
      "addResource",
      "saveResource",
      "rejectResource",
      "removeResource",
      "markResourceChecked",
    ]) {
      const start = service.indexOf(`export async function ${name}(`);
      expect(start, name).toBeGreaterThan(-1);
      const body = service.slice(start, service.indexOf("\nexport ", start + 1));
      expect(body, name).toMatch(/asOrganizer\(deps, member/);
    }
    expect(service).toMatch(/readResourceAdmin[\s\S]*isOrganizer\(member\.id\)/);
  });

  it("SC-016 a member's suggestion can only be stored as pending, with the member as author", () => {
    const adapter = read("src/server/adapters/supabase-resources.ts");
    const start = adapter.indexOf("async createSuggestion(");
    const body = adapter.slice(start, adapter.indexOf("async flagResource("));
    expect(body).toMatch(/status: "pending"/);
    expect(body).toMatch(/suggested_by: userId/);
    expect(body).not.toMatch(/approved|reviewed_by/);
  });

  it("SC-004 only the flag reads and writes use the service role, and the browser never sees it", () => {
    const adapter = read("src/server/adapters/supabase-resources.ts");
    expect(adapter.match(/createAdminClient\(/g)).toHaveLength(1);
    expect(adapter).toMatch(/const flags = createAdminClient\(env\);/);
    for (const file of [...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(/supabase-admin|SERVICE_ROLE/);
    }
  });

  it("SC-003 the adapter reads explicit columns, never the whole row", () => {
    const adapter = read("src/server/adapters/supabase-resources.ts");
    expect(adapter).not.toMatch(/select\("\*"\)|select\(\)/);
    expect(adapter).toMatch(/MEMBER_COLUMNS = "id, category, title, description, url"/);
  });

  it("SC-006 opening a link counts the event and nothing else", () => {
    const commands = read("src/server/resources/commands.ts");
    expect(commands).toMatch(/recordEvent\("resource_opened"\)/);
    expect(read("src/app/(app)/resources/actions.ts")).toMatch(
      /openedResourceAction\(\): Promise<void>/,
    );
  });
});
