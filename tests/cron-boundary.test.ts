// REQ-022 / SC-004, SC-014: the scheduled-job handlers, their Vercel Cron schedule, and the secret
// that guards them.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
const vercel = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };

describe("scheduled jobs boundary", () => {
  it("AC-01 only the cron trigger check reads CRON_SECRET, and only on the server", () => {
    const users = source.filter((f) => /env\.CRON_SECRET/.test(read(f)));
    expect(users).toEqual(["src/server/jobs/commands.ts"]);
    for (const file of source.filter((f) => /^\s*["']use client["']/m.test(read(f)))) {
      expect(read(file)).not.toMatch(/CRON_SECRET|process\.env/);
    }
  });

  it("SC-004 CRON_SECRET is named in .env.example without a value and never public", () => {
    const env = read(".env.example");
    expect(env).toMatch(/^CRON_SECRET=$/m);
    expect(env).not.toContain("NEXT_PUBLIC_CRON_SECRET");
  });

  it("the weekly recap runs Sundays at 16:00 UTC and the keep-alive once a day", () => {
    const byPath = Object.fromEntries(vercel.crons.map((c) => [c.path, c.schedule]));
    expect(byPath["/api/cron/weekly-recap"]).toBe("0 16 * * 0");
    expect(byPath["/api/cron/keep-alive"]).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
    expect(vercel.crons).toHaveLength(2);
  });

  it("every scheduled path has a Route Handler that checks the trigger first", () => {
    for (const { path } of vercel.crons) {
      const file = `src/app${path}/route.ts`;
      expect(existsSync(join(root, file))).toBe(true);
      const code = read(file);
      expect(code).toMatch(/request\.headers\.get\("authorization"\)/);
      expect(code).not.toMatch(/process\.env|searchParams|request\.url/);
      expect(code).not.toMatch(/export (async )?function (POST|PUT|PATCH|DELETE)/);
    }
  });

  it("the page routes of the app are not scheduled targets", () => {
    for (const { path } of vercel.crons) expect(path.startsWith("/api/cron/")).toBe(true);
  });

  it("AC-04 the keep-alive store only reads", () => {
    const code = read("src/server/adapters/supabase-keepalive.ts");
    expect(code).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    expect(code).not.toMatch(/select\("\*"\)/);
  });

  it("AC-02 the recap store writes only the sent record and the member's own email setting", () => {
    const code = read("src/server/adapters/supabase-recap.ts");
    const writes = [...code.matchAll(/\.from\("(\w+)"\)\s*\.(insert|update|upsert|delete)/g)].map(
      (m) => `${m[1]}.${m[2]}`,
    );
    expect(writes.sort()).toEqual(["member_settings.update", "recap_sent.upsert"]);
  });
});
