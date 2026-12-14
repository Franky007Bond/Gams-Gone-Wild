import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { text } from "@/ui/text";

// REQ-016 tests that look at how the Organizer console is built: an Organizer check on every
// call, no client-side authorization, no service-role client, no member identity in the group
// health path, and no ranking or shaming language.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const SERVER_FILES = [
  "src/domain/health.ts",
  "src/domain/trek.ts",
  "src/domain/motivation-admin.ts",
  "src/server/organizer/service.ts",
  "src/server/organizer/commands.ts",
  "src/server/trek/service.ts",
  "src/server/trek/commands.ts",
  "src/server/adapters/supabase-organizer.ts",
  "src/server/adapters/supabase-trek.ts",
];
const UI_FILES = [
  "src/ui/organizer/SuggestionItem.tsx",
  "src/ui/organizer/TrekDateForm.tsx",
  "src/ui/organizer/GroupHealthCards.tsx",
  "src/ui/trek/CountdownCard.tsx",
];
const PAGE_FILES = [
  "src/app/(app)/organizer/page.tsx",
  "src/app/(app)/organizer/suggestions/page.tsx",
  "src/app/(app)/organizer/suggestions/actions.ts",
  "src/app/(app)/organizer/trek/page.tsx",
  "src/app/(app)/organizer/trek/actions.ts",
  "src/app/(app)/organizer/health/page.tsx",
];

const NEGATIVE =
  /\b(miss(ed|es)?|fail(ed|s|ure)?|behind|short|lazy|slack(er|ing)?|disappoint\w*|guilt\w*|shame\w*|ashamed|should(n't| have)?|must|lose|lost|loser|worse|poor|bad|only)\b/i;
const RANKING =
  /\b(leaderboard|rank(ed|ing|s)?|top\s?\d*|best|winner|loser|beat|streak|workout)\b/i;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`export async function ${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const next = source.indexOf("\nexport ", start + 1);
  return source.slice(start, next === -1 ? undefined : next);
}

describe("REQ-016 content and tone", () => {
  it("no Organizer, countdown, or group health text is negative, shaming, or ranking language", () => {
    const all = [
      ...strings(text.organizerConsole),
      ...strings(text.suggestionQueue),
      ...strings(text.trekDate),
      ...strings(text.countdown),
      ...strings(text.groupHealth),
    ];
    expect(all.length).toBeGreaterThan(60);
    expect(all.filter((line) => NEGATIVE.test(line) || RANKING.test(line))).toEqual([]);
  });

  it("FR-13.7 the page says 'fewer than 3' in the words of the specification", () => {
    expect(text.groupHealth.fewerThan3).toBe("fewer than 3");
  });

  it("FR-9.8 the trek date form and the countdown ask for no route, distance, or ascent", () => {
    const code = (file: string) => read(file).replace(/\/\/.*$/gm, "");
    for (const file of [
      "src/ui/organizer/TrekDateForm.tsx",
      "src/ui/trek/CountdownCard.tsx",
      "src/domain/trek.ts",
      "src/server/trek/service.ts",
      "src/server/adapters/supabase-trek.ts",
    ]) {
      expect(code(file), file).not.toMatch(/route|distance|ascent|elevation/i);
    }
  });
});

describe("REQ-016 security tests", () => {
  it("SC-001 every command verifies the member before it does anything", () => {
    for (const file of ["src/server/organizer/commands.ts", "src/server/trek/commands.ts"]) {
      const commands = read(file);
      const functions = commands.match(/^export async function /gm)?.length ?? 0;
      const checks = commands.match(/await (requireMember|getCurrentMember)\(\);/g)?.length ?? 0;
      expect(functions, file).toBeGreaterThanOrEqual(3);
      expect(checks, file).toBe(functions);
      // The member id and the role are only ever taken from the verified session, never the form.
      expect(commands, file).not.toMatch(
        /formData\.get\("(userId|user_id|memberId|role|status|reviewed_by|approved_by|isOrganizer)"\)/,
      );
    }
  });

  it("SC-001 SC-016 every Organizer function checks the role before it touches data", () => {
    const service = read("src/server/organizer/service.ts");
    for (const name of ["saveSuggestion", "rejectSuggestion", "removeVideo", "markVideoChecked"]) {
      expect(functionBody(service, name), name).toMatch(/asOrganizer\(deps, member/);
    }
    for (const name of ["readOrganizerHome", "readSuggestionQueue", "readGroupHealth"]) {
      const body = functionBody(service, name);
      expect(body, name).toMatch(/isOrganizer\(member\.id\)/);
      // The role check comes first: the first store call in the function is the role check.
      expect(body.indexOf("deps.store."), name).toBe(body.indexOf("deps.store.isOrganizer("));
    }
    const trek = read("src/server/trek/service.ts");
    for (const name of ["readTrekSetting", "saveTrekDate"]) {
      const body = functionBody(trek, name);
      expect(body, name).toMatch(/isOrganizer\(member\.id\)/);
    }
    // The role check in saveTrekDate comes before the date is read.
    const save = functionBody(trek, "saveTrekDate");
    expect(save.indexOf("isOrganizer(")).toBeLessThan(save.indexOf("parseTrekDate("));
    // So does the role check of an edit, before the form fields are read.
    const edit = service.slice(service.indexOf("async function asOrganizer"));
    expect(edit).toMatch(/isOrganizer\(member\.id\)[\s\S]*await change\(\)/);
  });

  it("SC-001 the UI never decides who may act: no role check and no role prop in the components", () => {
    for (const file of UI_FILES) {
      expect(read(file), file).not.toMatch(/isOrganizer|\borganizers\b|\.role\b/);
    }
  });

  it("SC-004 the Organizer and trek adapters use no service-role client, and the browser never sees one", () => {
    for (const file of [
      "src/server/adapters/supabase-organizer.ts",
      "src/server/adapters/supabase-trek.ts",
    ]) {
      expect(read(file), file).not.toMatch(/createAdminClient|supabase-admin|SERVICE_ROLE/);
    }
    for (const file of [...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(/supabase-admin|SERVICE_ROLE|supabase-organizer/);
    }
  });

  it("SC-003 the adapters read explicit columns, never the whole row", () => {
    for (const file of [
      "src/server/adapters/supabase-organizer.ts",
      "src/server/adapters/supabase-trek.ts",
    ]) {
      expect(read(file), file).not.toMatch(/select\("\*"\)|select\(\)/);
    }
    expect(read("src/server/adapters/supabase-organizer.ts")).toMatch(
      /MOTIVATION_COLUMNS = "id, kind, body, attribution, video_url, status"/,
    );
  });

  it("SC-003 members read the trek date through the view that has no invite code", () => {
    const adapter = read("src/server/adapters/supabase-trek.ts");
    expect(adapter).toMatch(/\.from\("group_info"\)\s*\.select\("trek_start_date"\)/);
    expect(adapter).not.toMatch(/invite_code/);
  });

  it("SC-019 the exact inactive count is bucketed in the domain, and only the view leaves the service", () => {
    const service = read("src/server/organizer/service.ts");
    expect(functionBody(service, "readGroupHealth")).toMatch(
      /toGroupHealthView\(figures, content\)/,
    );
    expect(read("src/domain/health.ts")).toMatch(/inactive: bucketInactive\(figures\.inactive\)/);
    // The browser-facing view type has no numeric inactive field.
    const view = read("src/domain/health.ts");
    const start = view.indexOf("export interface GroupHealthView");
    const block = view.slice(start, view.indexOf("}", start));
    expect(block).toMatch(/inactive: InactiveCount;/);
    expect(block).not.toMatch(/inactive: number/);
    // The page and the cards receive the view, never the figures.
    for (const file of [...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(/HealthFigures|healthFigures/);
    }
  });

  it("FR-10.6 nothing in the group health path reads or returns a member's identity", () => {
    const adapter = read("src/server/adapters/supabase-organizer.ts");
    const start = adapter.indexOf("async healthFigures(");
    const body = adapter.slice(start);
    expect(body).not.toMatch(/display_name|user_id|profiles|email|avatar/);
    for (const file of [
      "src/domain/health.ts",
      "src/ui/organizer/GroupHealthCards.tsx",
      "src/app/(app)/organizer/health/page.tsx",
    ]) {
      expect(read(file).replace(/\/\/.*$/gm, ""), file).not.toMatch(
        /display_name|displayName|userId|user_id|email|avatar/,
      );
    }
  });

  it("SC-009 SC-010 the queue links only to a rebuilt address, opens it safely, and uses no raw HTML", () => {
    const item = read("src/ui/organizer/SuggestionItem.tsx");
    expect(item.match(/href=\{(.*?)\}/g)).toEqual(["href={item.href}"]);
    expect(read("src/domain/motivation-admin.ts")).toMatch(/canonicalVideoUrl\(id\)/);
    for (const file of UI_FILES) {
      const source = read(file);
      expect(source.match(/target="_blank"/g)?.length ?? 0, file).toBe(
        source.match(/rel="noopener noreferrer"/g)?.length ?? 0,
      );
    }
    for (const file of [...SERVER_FILES, ...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(
        /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|eval\(|\bfetch\s*\(|\bredirect\s*\(|node:(http|https|net|dns)/,
      );
    }
  });

  it("SC-016 an approval is one write that sets the reviewer, and only touches a pending item", () => {
    const adapter = read("src/server/adapters/supabase-organizer.ts");
    const start = adapter.indexOf("async updateMotivation(");
    const body = adapter.slice(start, adapter.indexOf("async rejectMotivation("));
    expect(body).toMatch(/status: "approved"/);
    expect(body).toMatch(/reviewed_by: approvedBy/);
    expect(body).toMatch(/\.eq\("status", approvedBy \? "pending" : "approved"\)/);
  });
});
