import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { text } from "@/ui/text";

// REQ-004 security tests that look at how the profile boundary is built: no sensitive values in
// URLs or HTML, no analytics side channel, emoji-only avatars, and setup placed outside the gate.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const PROFILE_FILES = [
  "src/domain/profile.ts",
  "src/server/profile/service.ts",
  "src/server/profile/commands.ts",
  "src/server/adapters/supabase-profile.ts",
];
const FORM_FILES = [
  "src/ui/profile/ProfileFields.tsx",
  "src/ui/profile/SetupForm.tsx",
  "src/ui/profile/SettingsForm.tsx",
];
const PAGE_FILES = [
  "src/app/setup/page.tsx",
  "src/app/setup/next/page.tsx",
  "src/app/(app)/settings/page.tsx",
];

describe("REQ-004 security tests", () => {
  it("SC-012 no profile page reads the query string, so no preference or name can travel in a URL", () => {
    for (const file of PAGE_FILES)
      expect(read(file), file).not.toMatch(/searchParams|useSearchParams/);
  });

  it("SC-012 forms post through Server Actions and never use GET", () => {
    for (const file of FORM_FILES) expect(read(file), file).not.toMatch(/method=["']get["']/i);
  });

  it("SC-010 member-typed values are never rendered as markup", () => {
    for (const file of [...FORM_FILES, ...PAGE_FILES]) {
      expect(read(file), file).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
  });

  it("SC-006 profile and preference code records no analytics events and uses no browser storage", () => {
    // REQ-019 (FR-13.1) adds exactly one count: the weekly-email opt-in, by name. Those plumbing
    // lines are removed here; anything else that mentions analytics still fails.
    const permitted =
      /import type \{ AnalyticsEventName \} from "@\/domain\/analytics-events";|import \{ recordEvent \} from "@\/server\/analytics\/events";|\/\*\* Counts an analytics event by name[^\n]*|AnalyticsEventName|countEvent: \(name\) => recordEvent\(name\),/g;
    for (const file of PROFILE_FILES) {
      const source = read(file).replace(permitted, "");
      expect(source, file).not.toMatch(/analytics|recordEvent|document\.cookie|localStorage/i);
    }
    const counted = PROFILE_FILES.flatMap((file) =>
      [...read(file).matchAll(/countEvent\?\.\(\s*"([a-z_]+)"/g)].map((m) => m[1]),
    );
    expect(counted).toEqual(["weekly_email_opt_in"]);
  });

  it("FR-1.8 the adapter writes emoji avatars only while Astro artwork is deferred (DQ-1)", () => {
    const adapter = read("src/server/adapters/supabase-profile.ts");
    expect(adapter).toMatch(/avatar_kind: "emoji"/);
    expect(adapter).not.toMatch(/["'`]astro_pose["'`]/);
  });

  it("SC-003 the adapter selects explicit columns, never *", () => {
    expect(read("src/server/adapters/supabase-profile.ts")).not.toMatch(/select\(\s*["'`]\*/);
  });

  it("SC-001 only the two member-owned tables are touched, always by the caller's own id", () => {
    const adapter = read("src/server/adapters/supabase-profile.ts");
    const tables = [...adapter.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
    expect(new Set(tables)).toEqual(new Set(["profiles", "member_settings"]));
    expect(adapter).not.toMatch(/SERVICE_ROLE|supabase-admin|createAdminClient/i);
  });

  it("FR-1.7 first-time setup sits outside the signed-in group so the gate cannot loop", () => {
    const layout = read("src/app/(app)/layout.tsx");
    expect(layout).toMatch(/needsSetup\(\)/);
    expect(layout).toMatch(/redirect\("\/setup"\)/);
    expect(read("src/app/setup/page.tsx")).not.toMatch(/needsSetup/);
  });

  it("FR-1.9 the setup form requires the privacy acknowledgement and shows the approved note", () => {
    const form = read("src/ui/profile/SetupForm.tsx");
    expect(form).toMatch(/name="privacyAcknowledged"[\s\S]*?required/);
    expect(form).toMatch(/data-privacy-note="approved"/);
    expect(form).not.toMatch(/placeholder/i);
  });

  it("DEC-002 the in-app privacy note matches _docs/PRIVACY_NOTICE.md word for word", () => {
    const strip = (line: string) =>
      line
        .replace(/\*\*/g, "")
        .replace(/^(- |## )/, "")
        .trim();
    // The document title, the date line, and the acknowledgement are shown separately.
    const SEPARATE = /^(# |## Acknowledgement|\*\*Last updated|☐)/;
    const lines = read("_docs/PRIVACY_NOTICE.md")
      .split(/\r?\n/)
      .filter((l) => l.trim() && !SEPARATE.test(l))
      .map(strip);
    const t = text.setup.privacy;
    const shown = new Set<string>();
    for (const s of t.sections) {
      shown.add(s.heading);
      for (const b of s.blocks) for (const l of typeof b === "string" ? [b] : b) shown.add(l);
    }
    // Bold in the document marks emphasis only; the app copy is plain text.
    for (const line of lines) expect(shown, line).toContain(line);
    expect(shown.size).toBe(lines.length);
    const date = read("_docs/PRIVACY_NOTICE.md").match(/\*\*Last updated:\*\* (.+)/)?.[1];
    expect(t.updated).toBe(`Last updated: ${date}`);
    expect(t.acknowledge).toBe(read("_docs/PRIVACY_NOTICE.md").match(/☐ \*\*(.+)\*\*/)?.[1]);
  });
});
