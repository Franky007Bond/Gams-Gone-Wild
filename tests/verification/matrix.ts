// REQ-028 verification matrix: which automated tests carry the Verification line of each ACTIVE
// SC-### rule in `_docs/SECURITY.md`, and which source files must stay at 100% coverage.
// tests/verification-matrix.test.ts checks this file against the specification, the test files,
// the Vitest/Playwright configuration, and the CI workflow, so it cannot drift silently.
//
// Plain TypeScript with node: imports only: `scripts/verification-report.ts` runs it under Node.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = process.cwd();

export const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

export interface SecurityRule {
  id: string;
  title: string;
  status: string;
  verification: string;
}

/** Every `SC-###` rule of the security specification, with its status and Verification line. */
export function parseSecurityRules(markdown: string): SecurityRule[] {
  const rule =
    /\*\*(SC-\d{3}) - ([^*\n]+)\*\*\n- \*\*Status:\*\* ([A-Z]+)[\s\S]*?\n- \*\*Verification:\*\* ([^\n]+)/g;
  return [...markdown.matchAll(rule)].map((m) => ({
    id: m[1] as string,
    title: m[2] as string,
    status: m[3] as string,
    verification: m[4] as string,
  }));
}

export const activeRules = (): SecurityRule[] =>
  parseSecurityRules(read("_docs/SECURITY.md")).filter((rule) => rule.status === "ACTIVE");

/** The CI job that runs a test file, decided by where it lives. */
export type Runner = "unit" | "db" | "e2e";

export function runnerOf(path: string): Runner {
  if (path.startsWith("tests/db/")) return "db";
  if (path.startsWith("e2e/")) return "e2e";
  return "unit";
}

export interface Evidence {
  /** Test files that exercise the rule. Each must name the rule's id in a comment or a test name. */
  tests: string[];
  /** The part of the Verification line no repository test can prove, and who checks it instead. */
  outsideRepository?: string;
}

/**
 * One entry per ACTIVE rule. Add the rule here in the same change that adds it to SECURITY.md, or
 * the matrix test fails. A rule's tests are never removed without another taking over.
 */
export const MATRIX: Record<string, Evidence> = {
  "SC-001": {
    tests: [
      "tests/security-matrix.test.ts",
      "tests/security-boundary.test.ts",
      "tests/db/rls.db.test.ts",
    ],
  },
  "SC-002": { tests: ["tests/security-matrix.test.ts", "tests/security-boundary.test.ts"] },
  "SC-003": {
    tests: [
      "tests/security-output.test.ts",
      "tests/security-boundary.test.ts",
      "tests/telemetry-controls.test.ts",
      "tests/accessibility-boundary.test.ts",
    ],
  },
  "SC-004": {
    tests: [
      "tests/security-boundary.test.ts",
      "tests/telemetry-controls.test.ts",
      "tests/migrations.test.ts",
    ],
  },
  "SC-005": { tests: ["tests/hardening-boundary.test.ts", "src/ui/import/ImportFlow.test.tsx"] },
  "SC-006": {
    tests: [
      "tests/telemetry-controls.test.ts",
      "tests/analytics-boundary.test.ts",
      "tests/db/usage.db.test.ts",
    ],
  },
  "SC-007": { tests: ["tests/telemetry-controls.test.ts", "tests/monitoring-boundary.test.ts"] },
  "SC-008": { tests: ["tests/hardening-boundary.test.ts", "tests/motivation-boundary.test.ts"] },
  "SC-009": { tests: ["tests/hardening-boundary.test.ts", "tests/resources-boundary.test.ts"] },
  "SC-010": {
    tests: [
      "tests/hardening-boundary.test.ts",
      "tests/resources-boundary.test.ts",
      "tests/accessibility-boundary.test.ts",
    ],
  },
  "SC-011": {
    tests: [
      "tests/security-boundary.test.ts",
      "tests/security-output.test.ts",
      "tests/accessibility-boundary.test.ts",
    ],
  },
  "SC-012": {
    tests: [
      "tests/security-boundary.test.ts",
      "tests/motivation-boundary.test.ts",
      "tests/resources-boundary.test.ts",
      "tests/accessibility-boundary.test.ts",
    ],
  },
  "SC-013": {
    tests: ["tests/security-matrix.test.ts", "tests/security-boundary.test.ts"],
    outsideRepository:
      "Export and deletion commands do not exist yet (REQ-018, #33, blocked on DEC-002/DEC-005); " +
      "the scoping tests cover every command that exists today. Add the export/delete tests here " +
      "when REQ-018 lands.",
  },
  "SC-014": {
    tests: [
      "tests/telemetry-controls.test.ts",
      "tests/cron-boundary.test.ts",
      "tests/recap-boundary.test.ts",
    ],
  },
  "SC-015": {
    tests: [
      "tests/launch-gate.test.ts",
      "tests/launch-gate-rules.test.ts",
      "tests/provider-record.test.ts",
      "src/server/adapters/sentry.test.ts",
    ],
    outsideRepository:
      "Provider regions, dated evidence, backups and limits are the owner's signed record " +
      "(AGENTS.md launch gate). The tests pin the Vercel region and the daily keep-alive, check the " +
      "record's shape, hold every verified value to its target, and fail `pnpm launch:check` while " +
      "any row or gate item is pending. Whether a verified value is true (region in the provider's " +
      "console, a real encrypted dump in EU storage) only the owner can check.",
  },
  "SC-016": {
    tests: [
      "tests/hardening-boundary.test.ts",
      "tests/resources-boundary.test.ts",
      "tests/db/rls.db.test.ts",
    ],
  },
  "SC-017": {
    tests: [
      "tests/telemetry-controls.test.ts",
      "tests/launch-gate.test.ts",
      "src/server/security/transport.test.ts",
      "src/server/security/headers.test.ts",
    ],
  },
  "SC-018": {
    tests: ["tests/db/rls.db.test.ts", "tests/db/members.db.test.ts", "tests/db/access.db.test.ts"],
  },
  "SC-019": { tests: ["tests/organizer-boundary.test.ts", "tests/db/health.db.test.ts"] },
  "SC-020": {
    tests: ["tests/hardening-boundary.test.ts", "tests/verification-matrix.test.ts"],
    outsideRepository:
      "Branch protection, required reviews, and the agent account's permissions are GitHub " +
      "settings. The owner checks them with the commands in the REQ-028 pull request description.",
  },
};

/**
 * AGENTS.md: 100% coverage for training load, trend hints, badge rules, goal progress, the import
 * reader and activity-type mapping, and authorization checks. Authorization checks are the files
 * that decide who may act: the role, removal and invite rules, and every server service that asks
 * the store `isOrganizer(...)` (checked by tests/verification-matrix.test.ts, so a new one cannot
 * be forgotten), plus the scheduled-job trigger check and the id check.
 */
export const CRITICAL_DOMAINS: Record<string, string[]> = {
  "training load and trend hints": ["src/domain/training.ts"],
  "badge rules": ["src/domain/badges.ts", "src/domain/challenges.ts"],
  "goal progress": ["src/domain/goals.ts"],
  "import reader and activity-type mapping": [
    "src/import/reader.ts",
    "src/import/activity-label.ts",
  ],
  "authorization checks": [
    "src/domain/members.ts",
    "src/domain/ids.ts",
    "src/server/analytics/service.ts",
    "src/server/astro/service.ts",
    "src/server/challenges/service.ts",
    "src/server/jobs/auth.ts",
    "src/server/members/service.ts",
    "src/server/organizer/service.ts",
    "src/server/resources/service.ts",
    "src/server/trek/service.ts",
  ],
};

/** Markdown for the CI job summary: each rule, its Verification line, and its tests. */
export function renderReport(): string {
  const lines = [
    "## Verification matrix (REQ-028)",
    "",
    "| Rule | Runs in | Tests | Outside the repository |",
    "| --- | --- | --- | --- |",
  ];
  for (const rule of activeRules()) {
    const evidence = MATRIX[rule.id];
    const files = evidence?.tests ?? [];
    const runners = [...new Set(files.map(runnerOf))].join(", ") || "none";
    const list = files.map((file) => `\`${file}\``).join("<br>") || "**none**";
    lines.push(
      `| ${rule.id} ${rule.title} | ${runners} | ${list} | ${evidence?.outsideRepository ?? ""} |`,
    );
  }
  lines.push("", "## 100% coverage paths", "", "| Area | Files |", "| --- | --- |");
  for (const [area, files] of Object.entries(CRITICAL_DOMAINS)) {
    lines.push(`| ${area} | ${files.map((file) => `\`${file}\``).join("<br>")} |`);
  }
  return `${lines.join("\n")}\n`;
}
