import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import dbConfig from "../vitest.db.config";
import rootConfig from "../vitest.config";
import {
  CRITICAL_DOMAINS,
  MATRIX,
  ROOT,
  activeRules,
  parseSecurityRules,
  read,
  renderReport,
  runnerOf,
} from "./verification/matrix";

// REQ-028 automated verification matrix and CI coverage enforcement. Test names start with the
// acceptance criterion they verify (AC-01 ... AC-04) and the rule they serve.
//   AC-01 every ACTIVE SC rule is linked to automated tests that run in CI
//   AC-02 the critical domains are held to 100% coverage
//   AC-03 a failed job, a missed threshold, a high audit finding, or a secret fails the gate
//   AC-04 a passing pull request on an up-to-date branch gets a green gate

interface RunnerConfig {
  test: {
    include: string[];
    exclude?: string[];
    coverage?: {
      include: string[];
      exclude: string[];
      thresholds: Record<string, number | Record<string, number>>;
      provider: string;
    };
  };
}
const root = rootConfig as unknown as RunnerConfig;
const db = dbConfig as unknown as RunnerConfig;

/** The glob forms Vitest configuration uses: `**`, `*`, and `{a,b}`. */
function globToRegExp(glob: string): RegExp {
  let source = "";
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob.charAt(i);
    if (glob.startsWith("**/", i)) {
      source += "(?:.*/)?";
      i += 2;
    } else if (glob.startsWith("/**", i) && i + 3 === glob.length) {
      source += "/.*";
      i += 2;
    } else if (c === "*") source += "[^/]*";
    else if (c === "{") source += "(?:";
    else if (c === "}") source += ")";
    else if (c === ",") source += "|";
    else source += c.replace(/[.+?^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}
const matchesAny = (path: string, globs: string[] = []) =>
  globs.some((glob) => globToRegExp(glob).test(path));

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(ROOT, path)).isDirectory() ? walk(path) : [path];
  });
}

const workflow = read(".github/workflows/ci.yml");
const manifest = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
const jobBlock = (name: string): string => {
  const match = workflow.match(
    new RegExp(`^ {2}${name}:\\n([\\s\\S]*?)(?=^ {2}[\\w-]+:\\n|$(?![\\s\\S]))`, "m"),
  );
  expect(match, `job ${name} exists in ci.yml`).not.toBeNull();
  return match?.[1] as string;
};

// Every check AGENTS.md requires, by the job that runs it. The exact names are the inputs for
// branch protection, so a rename or a new job is a deliberate change to this list.
const REQUIRED_JOBS = ["lint", "typecheck", "test", "e2e", "build", "audit", "db", "secret-scan"];
const GATE = "ci-gate";

// ---------------------------------------------------------------------------------------------
// AC-01 every ACTIVE SC Verification line has automated tests that run in CI
// ---------------------------------------------------------------------------------------------

describe("AC-01 every ACTIVE SC rule is linked to automated tests that run in CI", () => {
  const rules = activeRules();

  it("AC-01 the security specification is read: every rule has an id, a status, and a Verification line", () => {
    const all = parseSecurityRules(read("_docs/SECURITY.md"));
    expect(all.length).toBeGreaterThanOrEqual(20);
    expect(new Set(all.map((rule) => rule.id)).size).toBe(all.length);
    for (const rule of all) {
      expect(rule.verification.length, rule.id).toBeGreaterThan(20);
      expect(rule.status, rule.id).toMatch(/^[A-Z]+$/);
    }
    expect(rules.length).toBe(all.filter((rule) => rule.status === "ACTIVE").length);
  });

  it("AC-01 the matrix names exactly the ACTIVE rules, no more and no fewer", () => {
    expect(Object.keys(MATRIX).sort()).toEqual(rules.map((rule) => rule.id).sort());
  });

  it("AC-01 a new ACTIVE rule without tests is found, and a rule that is not ACTIVE is not required", () => {
    const fixture = [
      "**SC-097 - A new rule**",
      "- **Status:** ACTIVE",
      "- **Rule:** Something.",
      "- **Verification:** Something is checked by a test that does not exist yet.",
      "",
      "**SC-098 - An old rule**",
      "- **Status:** WITHDRAWN",
      "- **Rule:** Something else.",
      "- **Verification:** Not required any more by anything at all.",
    ].join("\n");
    const parsed = parseSecurityRules(fixture);
    expect(parsed.map((rule) => [rule.id, rule.status])).toEqual([
      ["SC-097", "ACTIVE"],
      ["SC-098", "WITHDRAWN"],
    ]);
    const missing = parsed
      .filter((rule) => rule.status === "ACTIVE")
      .filter((rule) => (MATRIX[rule.id]?.tests.length ?? 0) === 0);
    expect(missing.map((rule) => rule.id)).toEqual(["SC-097"]);
  });

  for (const rule of rules) {
    it(`AC-01 ${rule.id} has at least one automated test, and each one exists, names the rule, and runs`, () => {
      const evidence = MATRIX[rule.id];
      expect(
        evidence?.tests.length,
        `${rule.id} needs a test in tests/verification/matrix.ts`,
      ).toBeGreaterThan(0);
      expect(new Set(evidence?.tests).size).toBe(evidence?.tests.length);
      for (const path of evidence?.tests ?? []) {
        expect(existsSync(join(ROOT, path)), `${path} exists`).toBe(true);
        const text = read(path);
        // The rule's id appears in the file, so the link is visible from the test as well.
        expect(text, `${path} names ${rule.id}`).toContain(rule.id);
        // It holds at least one test and none is switched off.
        expect(text, `${path} has a test`).toMatch(/\b(?:it|test)(?:\.each\(|\()/);
        expect(text, `${path} skips a test`).not.toMatch(
          new RegExp(
            "\\b(?:it|test|describe)\\.(?:skip|todo|only|fails)\\b|\\bx(?:it|describe)\\b",
          ),
        );
        // And the job that CI runs for that kind of file picks it up.
        const runner = runnerOf(path);
        if (runner === "unit") {
          expect(path, `${path} is run by pnpm test`).toMatch(/\.test\.tsx?$/);
          expect(
            matchesAny(path, root.test.include),
            `${path} is included by vitest.config.ts`,
          ).toBe(true);
          expect(
            matchesAny(path, root.test.exclude),
            `${path} is excluded by vitest.config.ts`,
          ).toBe(false);
        } else if (runner === "db") {
          expect(
            matchesAny(path, db.test.include),
            `${path} is included by vitest.db.config.ts`,
          ).toBe(true);
        } else {
          expect(path, `${path} is run by Playwright`).toMatch(/^e2e\/.+\.spec\.ts$/);
        }
      }
    });
  }

  it("AC-01 the runners the matrix relies on are the ones CI runs", () => {
    expect(manifest.scripts.test).toBe("vitest run --coverage");
    expect(manifest.scripts["test:db"]).toBe("vitest run --config vitest.db.config.ts");
    expect(manifest.scripts["test:e2e"]).toBe("playwright test");
    expect(jobBlock("test")).toMatch(/^ +- run: pnpm test$/m);
    expect(jobBlock("db")).toMatch(/^ +- run: pnpm test:db$/m);
    expect(jobBlock("e2e")).toMatch(/^ +- run: pnpm test:e2e$/m);
  });

  it("AC-01 the CI job summary lists every ACTIVE rule with its tests", () => {
    const report = renderReport();
    for (const rule of rules) expect(report).toContain(rule.id);
    for (const evidence of Object.values(MATRIX)) {
      for (const path of evidence.tests) expect(report).toContain(path);
    }
    expect(report).not.toContain("**none**");
    expect(jobBlock("test")).toMatch(
      /node scripts\/verification-report\.ts >> "\$GITHUB_STEP_SUMMARY"/,
    );
  });
});

// ---------------------------------------------------------------------------------------------
// AC-02 critical domains at 100% coverage
// ---------------------------------------------------------------------------------------------

describe("AC-02 the critical domains are held to 100% coverage", () => {
  const coverage = root.test.coverage;
  const critical = Object.entries(CRITICAL_DOMAINS).flatMap(([area, files]) =>
    files.map((file) => ({ area, file })),
  );

  it("AC-02 the project target is at least 80% of lines, measured with V8 over all of src", () => {
    expect(coverage?.provider).toBe("v8");
    expect(coverage?.include).toEqual(["src/**/*.{ts,tsx}"]);
    const lines = coverage?.thresholds.lines;
    expect(typeof lines === "number" && lines >= 80).toBe(true);
    expect(coverage?.thresholds.autoUpdate).toBeUndefined();
  });

  it("AC-02 every area AGENTS.md names has files", () => {
    expect(Object.keys(CRITICAL_DOMAINS)).toEqual([
      "training load and trend hints",
      "badge rules",
      "goal progress",
      "import reader and activity-type mapping",
      "authorization checks",
    ]);
    for (const files of Object.values(CRITICAL_DOMAINS)) expect(files.length).toBeGreaterThan(0);
  });

  for (const { area, file } of critical) {
    it(`AC-02 ${file} (${area}) must reach 100% of lines, functions, branches, and statements`, () => {
      expect(existsSync(join(ROOT, file)), `${file} exists`).toBe(true);
      expect(matchesAny(file, coverage?.include), `${file} is measured`).toBe(true);
      expect(matchesAny(file, coverage?.exclude), `${file} is excluded from coverage`).toBe(false);
      expect(
        coverage?.thresholds[file],
        `${file} needs a 100% threshold in vitest.config.ts`,
      ).toEqual({
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      });
    });
  }

  it("AC-02 every server service that checks the Organizer role is on the list, so a new one cannot be forgotten", () => {
    const listed = new Set(critical.map((entry) => entry.file));
    const services = walk("src/server").filter(
      (path) => /\/service\.ts$/.test(path) && read(path).includes("isOrganizer("),
    );
    expect(services.length).toBeGreaterThanOrEqual(7);
    for (const path of services) expect(listed.has(path), `${path} checks the role`).toBe(true);
  });

  it("AC-02 coverage exclusions are the two empty barrels and nothing a threshold names", () => {
    expect(coverage?.exclude).toEqual([
      "src/**/*.test.{ts,tsx}",
      "src/**/*.d.ts",
      "src/domain/index.ts",
      "src/server/adapters/index.ts",
    ]);
    for (const key of Object.keys(coverage?.thresholds ?? {}).filter((k) => k.startsWith("src/"))) {
      expect(existsSync(join(ROOT, key)), `threshold ${key} names a file that exists`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// AC-03 and AC-04 the merge gate
// ---------------------------------------------------------------------------------------------

/** The script the gate job runs, taken from the workflow itself so the test cannot drift from it. */
function gateScript(): string {
  const match = jobBlock(GATE).match(/node -e '\n([\s\S]*?)\n\s*'\n/);
  expect(match, "the gate job runs a node script").not.toBeNull();
  return match?.[1] as string;
}

function runGate(results: Record<string, string>) {
  const needs = Object.fromEntries(
    Object.entries(results).map(([name, result]) => [name, { result, outputs: {} }]),
  );
  return spawnSync(process.execPath, ["-e", gateScript()], {
    input: JSON.stringify(needs),
    encoding: "utf8",
  });
}
const allGreen = () => Object.fromEntries(REQUIRED_JOBS.map((name) => [name, "success"]));

describe("AC-03 AC-04 SC-020 the CI gate is the one check that merging depends on", () => {
  it("AC-04 SC-020 CI has the required jobs plus the gate, and each job runs its command", () => {
    const jobs = [
      ...workflow.slice(workflow.indexOf("\njobs:")).matchAll(/^ {2}([\w-]+):\s*$/gm),
    ].map((match) => match[1]);
    expect(jobs).toEqual([...REQUIRED_JOBS, GATE]);
    expect(jobBlock("lint")).toMatch(/run: pnpm lint$/m);
    expect(jobBlock("lint")).toMatch(/run: pnpm format:check$/m);
    expect(jobBlock("typecheck")).toMatch(/run: pnpm typecheck$/m);
    expect(jobBlock("build")).toMatch(/run: pnpm build$/m);
    expect(jobBlock("audit")).toMatch(/run: pnpm audit --audit-level=high$/m);
    expect(jobBlock("secret-scan")).toMatch(/uses: gitleaks\/gitleaks-action@/);
  });

  it("AC-03 SC-020 the gate waits for every required job and runs even when one fails or is skipped", () => {
    const gate = jobBlock(GATE);
    const needs = gate
      .match(/^ {4}needs: \[([^\]]+)\]$/m)?.[1]
      ?.split(",")
      .map((name) => name.trim());
    expect(needs).toEqual(REQUIRED_JOBS);
    // A required check that is skipped counts as passed, so the gate must never be skipped.
    expect(gate).toMatch(/^ {4}if: always\(\)$/m);
    expect(gate).toContain("toJSON(needs)");
  });

  it("AC-04 SC-020 the gate is green when every required job succeeded", () => {
    const run = runGate(allGreen());
    expect(run.status).toBe(0);
    for (const name of REQUIRED_JOBS) expect(run.stdout).toContain(`${name}: success`);
  });

  for (const name of REQUIRED_JOBS) {
    for (const result of ["failure", "cancelled", "skipped"]) {
      it(`AC-03 SC-020 the gate fails when ${name} is ${result}`, () => {
        const run = runGate({ ...allGreen(), [name]: result });
        expect(run.status).toBe(1);
        expect(run.stdout).toContain(`::error::Not green: ${name}`);
      });
    }
  }

  it("AC-03 SC-020 the gate names every job that did not succeed", () => {
    const run = runGate({
      ...allGreen(),
      test: "failure",
      audit: "failure",
      "secret-scan": "failure",
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("::error::Not green: test, audit, secret-scan");
  });

  it("AC-03 SC-020 the gate fails on input it cannot read, rather than passing", () => {
    const run = spawnSync(process.execPath, ["-e", gateScript()], {
      input: "not json",
      encoding: "utf8",
    });
    expect(run.status).not.toBe(0);
  });

  it("AC-04 SC-020 on a pull request the gate also needs a branch that contains the current main", () => {
    const gate = jobBlock(GATE);
    expect(gate).toMatch(/git merge-base --is-ancestor origin\/main "\$HEAD_SHA"/);
    expect(gate).toMatch(/HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
    expect(gate).toMatch(/fetch-depth: 0/);
    // Both steps run for pull requests only; a push to main has no branch to compare.
    expect([...gate.matchAll(/if: github\.event_name == 'pull_request'/g)]).toHaveLength(2);
  });

  it("AC-03 SC-020 the gate job has no way to pass around a failure", () => {
    const gate = jobBlock(GATE);
    expect(gate).not.toMatch(/continue-on-error|\|\| true|exit 0|if: false/);
    expect(workflow).toMatch(/^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]/m);
  });

  it("AC-03 SC-020 the coverage thresholds sit inside the test job, so a missed target fails it", () => {
    expect(manifest.scripts.test).toContain("--coverage");
    expect(jobBlock("test")).toMatch(/run: pnpm test$/m);
    expect(root.test.coverage?.thresholds.lines).toBeGreaterThanOrEqual(80);
  });
});
