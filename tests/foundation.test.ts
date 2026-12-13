import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

function sourceFiles(dir: string): string[] {
  const abs = join(root, dir);
  try {
    statSync(abs);
  } catch {
    return [];
  }
  return readdirSync(abs, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name))
    .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"));
}

function importsOf(file: string): string[] {
  const src = read(file);
  return [...src.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]);
}

const vendor = /^(@supabase\/|resend$|@sentry\/|recharts$)/;

describe("REQ-001 acceptance criteria", () => {
  it("AC-01 package.json defines install-driven lint, typecheck, test, build, and format commands", () => {
    const pkg = JSON.parse(read("package.json"));
    for (const script of ["dev", "build", "lint", "typecheck", "test", "format"]) {
      expect(pkg.scripts[script], `missing script ${script}`).toBeTruthy();
    }
    expect(pkg.scripts.typecheck).toBe("tsc --noEmit");
    expect(pkg.engines.node).toContain("24");
  });

  it("AC-01 Vitest enforces the 80% line coverage floor", () => {
    // The 80% line floor stays first; per-file 100% entries (AGENTS.md) may follow it.
    expect(read("vitest.config.ts")).toMatch(/thresholds:\s*{\s*lines:\s*80\s*[,}]/);
  });

  it("AC-02 CI reports lint, typecheck, test, e2e, build, audit, and secret-scan jobs on pull requests", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toMatch(/^on:\s*\n\s+pull_request:/m);
    for (const job of ["lint", "typecheck", "test", "e2e", "build", "audit", "secret-scan"]) {
      expect(ci, `missing job ${job}`).toMatch(new RegExp(`^  ${job}:`, "m"));
    }
  });

  it("AC-02 dependency audit runs at high severity", () => {
    expect(read(".github/workflows/ci.yml")).toContain("pnpm audit --audit-level=high");
  });

  it("AC-03 presentation code does not import server adapters or vendor SDKs (DR-1, DR-5)", () => {
    const offenders = [...sourceFiles("src/ui"), ...sourceFiles("src/app")]
      .filter((f) => !f.startsWith("src/app/api/"))
      .flatMap((f) => {
        // Server Actions (`actions.ts`), Route Handlers (`route.ts`), and Server Component pages
        // (`page.tsx` and the signed-in `layout.tsx`, which read through the same commands) are the application boundary
        // (OD-003): they may call `@/server` commands, never vendor SDKs. Components under
        // `src/ui` may not import `@/server` at all.
        const isCommandBoundary = /(^|\/)(actions\.ts|route\.ts|page\.tsx|layout\.tsx)$/.test(f);
        // The chart adapter (DR-5) is the one presentation module allowed to import the chart
        // library; everything else must go through it.
        const isChartAdapter = f.startsWith("src/ui/charts/");
        return importsOf(f)
          .filter(
            (i) =>
              (!isCommandBoundary && i.startsWith("@/server")) ||
              (vendor.test(i) && !(isChartAdapter && i === "recharts")),
          )
          .map((i) => `${f} -> ${i}`);
      });
    expect(offenders).toEqual([]);
  });

  it("AC-03 domain code does not import React, Next.js, vendor SDKs, or its callers (DR-2, DR-7)", () => {
    const offenders = sourceFiles("src/domain").flatMap((f) =>
      importsOf(f)
        .filter((i) => /^(react|next)(\/|$)/.test(i) || vendor.test(i) || /^@\/(ui|server)/.test(i))
        .map((i) => `${f} -> ${i}`),
    );
    expect(offenders).toEqual([]);
  });

  it("AC-03 server adapters expose contracts for every vendor seam named in ARCHITECTURE.md (DR-5)", () => {
    const src = read("src/server/adapters/index.ts");
    for (const seam of ["Persistence", "Email", "Monitoring", "Video"]) {
      expect(src).toContain(`export interface ${seam}Adapter`);
    }
  });

  it("AC-03 the boundary scan detects a violation (guards against a vacuous pass)", () => {
    const sample = `import { createClient } from "@supabase/supabase-js";\nimport x from "@/server/adapters";`;
    const found = [...sample.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(found.some((i) => vendor.test(i))).toBe(true);
    expect(found.some((i) => i.startsWith("@/server"))).toBe(true);
  });
});

describe("REQ-001 security tests", () => {
  it("secrets and env files are git-ignored except the example", () => {
    const ignore = read(".gitignore");
    expect(ignore).toContain(".env*");
    expect(ignore).toContain("!.env.example");
  });

  it("CI runs a secret scan and the workflow grants only read permissions by default", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toMatch(/gitleaks/i);
    expect(ci).toMatch(/permissions:\s*\n\s+contents:\s*read/);
  });
});
