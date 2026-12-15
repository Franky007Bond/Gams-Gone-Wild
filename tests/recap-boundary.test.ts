// REQ-021 / SC-004, SC-014: the email provider and the unsubscribe secret stay on the server, and
// the unsubscribe page changes nothing until the button is pressed.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

function files(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? files(path) : [path];
  });
}

const source = files("src").filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f));

describe("weekly recap boundary", () => {
  it("SC-004 only the email adapter imports the Resend SDK", () => {
    const users = source.filter((f) => /from ["']resend["']/.test(read(f)));
    expect(users).toEqual(["src/server/adapters/resend.ts"]);
  });

  it("SC-004 no client component reads the email or unsubscribe secrets", () => {
    for (const file of source.filter((f) => /^\s*["']use client["']/m.test(read(f)))) {
      expect(read(file)).not.toMatch(/RESEND_|UNSUBSCRIBE_SECRET|process\.env/);
    }
  });

  it("SC-004 the secrets are named in .env.example without values and never public", () => {
    const env = read(".env.example");
    for (const name of ["RESEND_API_KEY", "RESEND_FROM", "UNSUBSCRIBE_SECRET"]) {
      expect(env).toMatch(new RegExp(`^${name}=$`, "m"));
      expect(env).not.toContain(`NEXT_PUBLIC_${name}`);
    }
  });

  it("AC-03 opening the unsubscribe page changes nothing: only the form action does", () => {
    const page = read("src/app/unsubscribe/page.tsx");
    expect(page).not.toMatch(/unsubscribeWithToken|setWeeklyEmail/);
    expect(page).toContain("action={unsubscribeAction}");
    expect(read("src/app/unsubscribe/actions.ts")).toContain("unsubscribeWithToken");
  });

  it("AC-03 the result page address carries no token or member", () => {
    expect(read("src/app/unsubscribe/actions.ts")).toMatch(/redirect\(`\/unsubscribe\?result=/);
  });

  it("the recap reads activities only through the per-member store method", () => {
    const store = read("src/server/adapters/supabase-recap.ts");
    expect(store).not.toMatch(/select\("\*"\)/);
    expect(read("src/server/recap/service.ts")).not.toMatch(/listAllActivities|\.from\(/);
  });
});
