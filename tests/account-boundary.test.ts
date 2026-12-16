import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// REQ-018 static checks (SC-004, SC-013): the browser never names a member, the service-role
// client stays on the server, and the export file is built only from the explicit field copies.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("REQ-018 boundaries", () => {
  it("AC-04 the commands and actions take no member identifier and never read one from a form", () => {
    for (const file of ["src/server/account/commands.ts", "src/app/(app)/settings/actions.ts"]) {
      const source = read(file);
      expect(source, file).not.toMatch(
        /export (async )?function \w+\([^)]*\b(id|userId|memberId)\b/,
      );
      expect(source, file).not.toMatch(
        /formData\.get\(["'](id|userId|user_id|memberId|member_id)["']\)/,
      );
    }
    // The only form field read is the confirmation.
    const gets = [
      ...read("src/server/account/commands.ts").matchAll(/formData\.get\(["'](\w+)["']\)/g),
    ];
    expect(gets.map((m) => m[1])).toEqual(["confirmed"]);
  });

  it("AC-04 every command verifies the member before it builds a store", () => {
    const source = read("src/server/account/commands.ts");
    for (const name of ["submitDataExport", "submitAccountDeletion"]) {
      const body = source.slice(source.indexOf(`function ${name}(`));
      expect(body.indexOf("requireMember()"), name).toBeGreaterThan(-1);
      expect(body.indexOf("requireMember()"), name).toBeLessThan(body.indexOf("deps()"));
    }
  });

  it("SC-013 the read adapter filters on the member and names its columns", () => {
    const adapter = read("src/server/adapters/supabase-account.ts");
    expect(adapter).not.toMatch(/SERVICE_ROLE|supabase-admin|createAdminClient/);
    expect(adapter).not.toMatch(/select\(["'`]\*/);
    expect((adapter.match(/\.eq\("user_id", userId\)/g) ?? []).length).toBe(4); // role check, activities, goals, favorites
  });

  it("SC-004 the service-role deletion is reached only through the shared server removal store", () => {
    const commands = read("src/server/account/commands.ts");
    expect(commands).toMatch(/createMemberRemovalStore\(\)/);
    expect(commands).not.toMatch(/supabase-admin|SERVICE_ROLE/);
    expect(read("src/ui/profile/AccountPanel.tsx")).not.toMatch(/supabase|SERVICE_ROLE/i);
  });

  it("the panel keeps the export out of URLs and storage", () => {
    const panel = read("src/ui/profile/AccountPanel.tsx");
    expect(panel).not.toMatch(/localStorage|sessionStorage|router\.(push|replace)|location\./);
  });

  it("the confirmation is explicit and the deletion warns that it is final", () => {
    const panel = read("src/ui/profile/AccountPanel.tsx");
    expect(panel).toMatch(/role="alertdialog"/);
    expect(panel).toMatch(/name="confirmed" value="yes"/);
    const text = read("src/ui/text.ts");
    expect(text).toMatch(/This cannot be undone/);
    expect(text).toMatch(/withdraws your consent/);
  });
});
