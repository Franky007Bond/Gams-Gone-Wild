// Launch gate (REQ-027; SC-015, AGENTS.md). Production launch is blocked until the provider
// verification record in `_docs/SECURITY.md` is complete and the owner has signed every launch-gate
// item. This module reads those two tables and returns what still blocks launch. It decides
// nothing itself: the targets are the ones the specification fixes, and any table that is missing,
// renamed, or unreadable counts as not ready, so the gate fails closed.
//
// Plain TypeScript with no imports: `scripts/launch-check.ts` runs it under Node.

export interface RecordRow {
  item: string;
  target: string;
  verified: string;
}

export interface GateRow {
  item: string;
  status: string;
  signed: string;
}

export interface Blocker {
  /** The table row that blocks launch. */
  item: string;
  reason: string;
}

export interface LaunchGateReport {
  ready: boolean;
  blockers: Blocker[];
}

/** The nine rows of the provider verification record and the fixed target of each (SC-015). */
export const RECORD_TARGETS: Readonly<Record<string, string>> = {
  "Supabase region": "`eu-central-1`",
  "Vercel function region": "`fra1`",
  "Resend region": "`eu-west-1`",
  "Sentry data region": "EU (`de.sentry.io`)",
  "SDK pins": "Exact versions in pnpm lockfile",
  "Supabase inactivity pause": "Daily keep-alive cron active",
  Backups: "Weekly encrypted dump stored in EU",
  "Free-tier limits": "Recorded for Vercel, Supabase, Resend, Sentry",
  "Email limits": "Resend about 3,000/month and 100/day sufficient for 30 members",
};

/** The launch-gate items AGENTS.md lists, in order. The last one is the owner's sign-off. */
export const GATE_ITEMS: readonly string[] = [
  "Provider verification record complete (SC-015)",
  "Privacy note approved (OD-010)",
  "Launch content present (FR-7.17, FR-8.8)",
  "Pre-launch fact check done (OQ-3)",
  "Owner sign-off",
];

/** What a region row must name besides its date. The target text has the backticks removed. */
const REGION_ROWS = ["Supabase region", "Vercel function region", "Resend region"] as const;
const DATE = /\d{4}-\d{2}-\d{2}/;

const PENDING = "Pending";
const DONE = "Done";

function cells(line: string): string[] {
  return line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

/** The body rows of the first table under a `## ` heading, or null when the heading is absent. */
function tableUnder(markdown: string, heading: string): string[][] | null {
  const start = markdown.indexOf(`\n## ${heading}\n`);
  if (start < 0) return null;
  const section = markdown.slice(start + 1).split("\n## ")[0] as string;
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map(cells)
    .filter((row) => !/^(Item|-+)$/.test(row[0] ?? ""));
}

export function parseProviderRecord(markdown: string): RecordRow[] | null {
  const rows = tableUnder(markdown, "Provider verification record");
  if (!rows) return null;
  return rows.map(([item = "", target = "", verified = ""]) => ({ item, target, verified }));
}

export function parseLaunchGate(markdown: string): GateRow[] | null {
  const rows = tableUnder(markdown, "Launch gate");
  if (!rows) return null;
  return rows.map(([item = "", status = "", signed = ""]) => ({ item, status, signed }));
}

/** Why a record row does not yet prove its target, or null when it does. */
export function recordProblem(row: RecordRow): string | null {
  const value = row.verified;
  if (value === PENDING) return "pending";
  if (!DATE.test(value)) return "no verification date (YYYY-MM-DD)";
  const target = RECORD_TARGETS[row.item];
  if (target === undefined) return "not a row of the specification";
  if (row.target !== target) return "the target was changed";
  const plain = target.replaceAll("`", "");
  if ((REGION_ROWS as readonly string[]).includes(row.item) && !value.includes(plain)) {
    return `verified value does not name ${plain}`;
  }
  if (row.item === "Sentry data region" && !value.includes("de.sentry.io")) {
    return "verified value does not name de.sentry.io";
  }
  if (row.item === "Backups" && !(/encrypted/i.test(value) && /\bEU\b/.test(value))) {
    return "verified value must state that the dump is encrypted and stored in the EU";
  }
  if (row.item === "Supabase inactivity pause" && !/keep-alive/i.test(value)) {
    return "verified value does not name the keep-alive job";
  }
  if (row.item === "Free-tier limits") {
    const missing = ["Vercel", "Supabase", "Resend", "Sentry"].filter((p) => !value.includes(p));
    if (missing.length > 0) return `no limits recorded for ${missing.join(", ")}`;
  }
  return null;
}

/** Why a launch-gate row is not signed, or null when it is. */
export function gateProblem(row: GateRow): string | null {
  if (row.status === DONE && DATE.test(row.signed)) return null;
  if (row.status === DONE) return "marked Done without a sign-off date (YYYY-MM-DD)";
  if (row.status === PENDING) return "pending";
  return `status must be Pending or Done, not "${row.status}"`;
}

/** Every reason production launch is still blocked. An empty list is the only way to be ready. */
export function evaluateLaunchGate(securityMarkdown: string): LaunchGateReport {
  const blockers: Blocker[] = [];

  const record = parseProviderRecord(securityMarkdown);
  if (!record) {
    blockers.push({ item: "Provider verification record", reason: "section not found" });
  } else {
    const names = record.map((row) => row.item);
    for (const item of Object.keys(RECORD_TARGETS)) {
      if (!names.includes(item)) blockers.push({ item, reason: "row missing from the record" });
    }
    for (const row of record) {
      const problem = recordProblem(row);
      if (problem) blockers.push({ item: row.item, reason: problem });
    }
  }

  const gate = parseLaunchGate(securityMarkdown);
  if (!gate) {
    blockers.push({ item: "Launch gate", reason: "section not found" });
  } else {
    for (const item of GATE_ITEMS) {
      const row = gate.find((candidate) => candidate.item === item);
      if (!row) {
        blockers.push({ item, reason: "row missing from the launch gate" });
        continue;
      }
      const problem = gateProblem(row);
      if (problem) blockers.push({ item, reason: problem });
    }
  }

  return { ready: blockers.length === 0, blockers };
}

/** Markdown for the CI job summary and the terminal. */
export function renderLaunchGate(report: LaunchGateReport): string {
  const head = report.ready
    ? "## Launch gate\n\nReady: every provider-record row is verified and every gate item is signed.\n"
    : `## Launch gate\n\nBLOCKED: ${report.blockers.length} item(s) must be cleared before production launch (SC-015).\n`;
  if (report.ready) return head;
  const lines = report.blockers.map((blocker) => `- ${blocker.item}: ${blocker.reason}`);
  return `${head}\n${lines.join("\n")}\n`;
}
