import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { text } from "@/ui/text";

// REQ-014 tests that look at how the motivation boundary is built: no viewing history, no external
// request before a tap, no content writes by members, and no sensitive value in a URL.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const SERVER_FILES = [
  "src/domain/motivation.ts",
  "src/server/motivation/service.ts",
  "src/server/motivation/commands.ts",
  "src/server/adapters/supabase-motivation.ts",
  "src/server/adapters/youtube.ts",
];
const UI_FILES = [
  "src/ui/motivation/MotivationExperience.tsx",
  "src/ui/motivation/VideoPlayer.tsx",
  "src/ui/motivation/SuggestForm.tsx",
  "src/ui/motivation/FavoritesList.tsx",
];
const PAGE_FILES = ["src/app/(app)/motivation/page.tsx", "src/app/(app)/profile/page.tsx"];

// The same words the goal, feed, badge, and challenge text may not use (DESIGN.md Voice). The
// moods are named by FR-7.2 and are labels the member picks, so they are not scanned.
const NEGATIVE =
  /\b(miss(ed|es)?|fail(ed|s|ure)?|behind|short|lazy|slack(er|ing)?|disappoint\w*|guilt\w*|shame\w*|ashamed|should(n't| have)?|must|lose|lost|loser|worse|poor|bad|only)\b/i;
const RANKING =
  /\b(leaderboard|rank(ed|ing|s)?|top\s?\d*|best|winner|loser|beat|streak|workout)\b/i;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("REQ-014 tone rules", () => {
  it("AC-03 no motivation text is negative, shaming, or ranking language", () => {
    const all = Object.entries(text.motivation)
      .filter(([key]) => key !== "moods")
      .flatMap(([, value]) => strings(value));
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((line) => NEGATIVE.test(line) || RANKING.test(line))).toEqual([]);
  });

  it("AC-03 Maybe tomorrow ends cheerfully", () => {
    expect(text.motivation.tomorrow).toMatch(/see you/i);
  });

  it("FR-7.2 offers exactly the five moods the specification names", () => {
    expect(Object.values(text.motivation.moods)).toEqual([
      "Tired",
      "No time",
      "Bad weather",
      "Sore muscles",
      "Just lazy",
    ]);
  });
});

describe("REQ-014 security tests", () => {
  it("FR-7.16 keeps no viewing history: nothing is stored about which item was shown", () => {
    for (const file of [...SERVER_FILES, ...UI_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(
        /localStorage|sessionStorage|indexedDB|document\.cookie|viewed|view_history|watch_history|shown_items/i,
      );
    }
    const adapter = read("src/server/adapters/supabase-motivation.ts");
    // The only tables the adapter writes: favorites (own rows), pending suggestions, and flags
    // (an item id, a source, and the reporting member, with the service role).
    const written = [
      ...adapter.matchAll(/\.from\("(\w+)"\)\s*\.(insert|delete|update|upsert)/g),
    ].map((m) => `${m[1]}.${m[2]}`);
    expect(written.sort()).toEqual(
      [
        "content_flags.insert",
        "favorites.delete",
        "favorites.insert",
        "motivation_items.insert",
      ].sort(),
    );
  });

  it("SC-006 counts only the three allowlisted motivation events and attaches nothing to them", () => {
    const service = read("src/server/motivation/service.ts");
    const events = [...service.matchAll(/countEvent\("(\w+)"\)/g)].map((m) => m[1]);
    expect([...new Set(events)].sort()).toEqual(
      ["favorite_saved", "mood_picker_used", "motivation_used"].sort(),
    );
    for (const name of events) expect(ANALYTICS_EVENT_NAMES as readonly string[]).toContain(name);
    expect(service).not.toMatch(/countEvent\([^)"]*,/);
  });

  it("SC-008 nothing external is requested by the page itself: no thumbnails, scripts, or links to the provider", () => {
    for (const file of [...UI_FILES, ...PAGE_FILES]) {
      const source = read(file);
      expect(source, file).not.toMatch(
        /img\.youtube|ytimg|iframe_api|youtube\.com|youtu\.be|<script/i,
      );
      expect(source, file).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
    // The one frame, and only after the tap.
    const player = read("src/ui/motivation/VideoPlayer.tsx");
    expect(player.match(/<iframe/g)).toHaveLength(1);
    expect(player).toMatch(/isApprovedEmbedUrl\(embedUrl\)/);
  });

  it("SC-009 video addresses come only from the domain builder and the privacy-enhanced origin", () => {
    const domain = read("src/domain/motivation.ts");
    expect(domain).toMatch(/https:\/\/www\.youtube-nocookie\.com/);
    expect(domain.match(/youtube-nocookie/g)!.length).toBeGreaterThan(0);
    const adapter = read("src/server/adapters/youtube.ts");
    expect(adapter).toMatch(/redirect: "error"/);
    expect(adapter).not.toMatch(/\$\{[^}]*(url|body|attribution)[^}]*\}/i);
  });

  it("SC-016 a member can only insert pending suggestions and never edit, approve, or delete content", () => {
    const adapter = read("src/server/adapters/supabase-motivation.ts");
    expect(adapter).not.toMatch(/motivation_items["']\)\s*\.(update|delete|upsert)/);
    expect(adapter).toMatch(/status: "pending"/);
    expect(adapter).not.toMatch(/status: "approved"|approved_at|reviewed_by/);
    const service = read("src/server/motivation/service.ts");
    expect(service).not.toMatch(/approveItem|rejectItem|updateItem|deleteItem|setStatus/);
  });

  it("SC-003 the adapter selects explicit columns and never exposes status, author, or approver", () => {
    const adapter = read("src/server/adapters/supabase-motivation.ts");
    expect(adapter).not.toMatch(/select\("\*"\)|select\(`\*`\)/);
    const columns = adapter.match(/const ITEM_COLUMNS =\s*"([^"]+)"/)![1]!;
    expect(columns).not.toMatch(/status|suggested_by|reviewed_by|approved_at/);
  });

  it("SC-001 every command verifies the member first, and the adapter filters by the caller's id", () => {
    const commands = read("src/server/motivation/commands.ts");
    const exported = [...commands.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    expect(exported.length).toBe(5);
    expect([...commands.matchAll(/await requireMember\(\)/g)]).toHaveLength(exported.length);
    const adapter = read("src/server/adapters/supabase-motivation.ts");
    expect(adapter).toMatch(/\.eq\("user_id", userId\)/);
  });

  it("SC-012 no motivation page reads the query string, so a mood cannot travel in a URL", () => {
    for (const file of [...PAGE_FILES, ...UI_FILES]) {
      expect(read(file), file).not.toMatch(/searchParams|useSearchParams|router\.push|location\./);
    }
  });

  it("forms post through Server Actions and never use GET", () => {
    for (const file of UI_FILES) expect(read(file), file).not.toMatch(/method=["']get["']/i);
  });
});
