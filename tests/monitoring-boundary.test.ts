import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// REQ-020 tests that look at how the monitoring boundary is built: the provider is reached from
// one adapter only, no crash path forwards request or error text, and the browser sends nothing.
const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (source: string) =>
  source
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name))
    .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"));
}

describe("REQ-020 security tests", () => {
  it("SC-004 the provider address and its key are read in the adapter and nowhere else", () => {
    const offenders = sourceFiles("src").filter(
      (file) =>
        file !== "src/server/adapters/sentry.ts" &&
        /sentry\.io|SENTRY_DSN|X-Sentry-Auth/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("SC-004 the DSN is never prefixed for the browser or used in a client component", () => {
    expect(read(".env.example")).not.toMatch(/NEXT_PUBLIC_SENTRY/);
    for (const file of sourceFiles("src")) {
      const source = read(file);
      if (/^["']use client["']/.test(source)) {
        expect(source, file).not.toMatch(/SENTRY|@\/server/);
      }
    }
  });

  it("SC-007 the adapter has no way to send a message, request, user, or header", () => {
    const adapter = code(read("src/server/adapters/sentry.ts"));
    expect(adapter).not.toMatch(/\.message|request\s*:|user\s*:|headers\s*:\s*\{[^}]*cookie/i);
    expect(adapter).not.toMatch(/@sentry\//);
    // The one event builder is the whole payload.
    expect(adapter.match(/function toEvent\(/g)).toHaveLength(1);
  });

  it("SC-007 the redaction rule never reads the error message", () => {
    expect(code(read("src/domain/error-report.ts"))).not.toMatch(
      /\.message\b|String\(error\)|`\$\{error|JSON\.stringify\(error/,
    );
  });

  it("SC-007 the crash hook forwards the error only, not the request or the route context", () => {
    const hook = code(read("src/instrumentation.ts"));
    expect(hook).toMatch(
      /onRequestError[^=]*= async \(error\) => \{\s*await reportCrash\(error\);/,
    );
    expect(hook).not.toMatch(/\brequest\b|\bcontext\b|headers|cookie|routePath/);
  });

  it("SC-007 the crash screens call the report with no argument and never read the error text", () => {
    for (const file of ["src/app/error.tsx", "src/app/global-error.tsx"]) {
      const source = read(file);
      expect(source, file).toMatch(/reportBrowserCrashAction\(\)/);
      expect(source, file).not.toMatch(/error\.message|error\.stack|String\(error\)|console\./);
      expect(source, file).not.toMatch(/\{error\}/);
    }
    expect(read("src/app/monitoring/actions.ts")).toMatch(
      /reportBrowserCrashAction\(\): Promise<void>/,
    );
  });

  it("SC-007 the import report sends the category alone and only for a verified member", () => {
    const actions = read("src/app/(app)/log/actions.ts");
    const start = actions.indexOf("export async function reportImportErrorAction(");
    const body = actions.slice(start, actions.indexOf("\n}", start));
    expect(body).toMatch(/if \(!\(await getCurrentMember\(\)\)\) return;/);
    expect(body).toMatch(/reportImportFailure\(\)/);
    expect(body).not.toMatch(/formData|arguments|\.\.\./);
  });

  it("SC-014 a failed recap run is reported from the one place that runs it", () => {
    const commands = read("src/server/recap/commands.ts");
    expect(commands).toMatch(/reportRecapFailure\(\{ error \}/);
    expect(commands).toMatch(/counts: \{ considered: run\.considered, failed: run\.failed \}/);
  });

  it("SC-006 monitoring reports are not analytics events and add nothing to the counter", () => {
    for (const file of sourceFiles("src/server/monitoring")) {
      expect(read(file), file).not.toMatch(/recordEvent|supabase|createEventCounter/);
    }
  });
});
