import { describe, expect, it } from "vitest";
import {
  GATE_ITEMS,
  RECORD_TARGETS,
  evaluateLaunchGate,
  gateProblem,
  parseLaunchGate,
  parseProviderRecord,
  recordProblem,
  renderLaunchGate,
} from "./verification/launch-gate";

const VERIFIED: Record<string, string> = {
  "Supabase region": "eu-central-1, 2026-12-20",
  "Vercel function region": "fra1, 2026-12-20",
  "Resend region": "eu-west-1, 2026-12-20",
  "Sentry data region": "de.sentry.io, 2026-12-20",
  "SDK pins": "2026-12-20 matches pnpm-lock.yaml",
  "Supabase inactivity pause": "2026-12-20 keep-alive ran daily for 7 days",
  Backups: "2026-12-20 encrypted dump, stored in EU (Frankfurt), latest 2026-12-19",
  "Free-tier limits": "2026-12-20 Vercel, Supabase, Resend and Sentry recorded",
  "Email limits": "2026-12-20 3,000/month, 100/day",
};

function document(
  verified: Record<string, string> = {},
  gate: Record<string, [string, string]> = {},
): string {
  const record = Object.entries(RECORD_TARGETS)
    .map(([item, target]) => `| ${item} | ${target} | ${verified[item] ?? "Pending"} |`)
    .join("\n");
  const rows = GATE_ITEMS.map((item) => {
    const [status, signed] = gate[item] ?? ["Pending", "Pending"];
    return `| ${item} | ${status} | ${signed} |`;
  }).join("\n");
  return [
    "# Security",
    "",
    "## Provider verification record",
    "",
    "Intro text.",
    "",
    "| Item | Target | Verified value and date |",
    "| --- | --- | --- |",
    record,
    "",
    "## Launch gate",
    "",
    "| Item | Status | Signed (owner, date) |",
    "| --- | --- | --- |",
    rows,
    "",
    "## Open Security Decisions",
    "",
  ].join("\n");
}

const SIGNED = Object.fromEntries(
  GATE_ITEMS.map((item) => [item, ["Done", "2026-12-21"] as [string, string]]),
);
const items = (report: { blockers: { item: string }[] }) => report.blockers.map((b) => b.item);

describe("REQ-027 AC-04 launch stays blocked until every gate is cleared (SC-015)", () => {
  it("is blocked, naming every row, when nothing is verified", () => {
    const report = evaluateLaunchGate(document());
    expect(report.ready).toBe(false);
    expect(items(report)).toEqual([...Object.keys(RECORD_TARGETS), ...GATE_ITEMS]);
    expect(report.blockers.every((blocker) => blocker.reason === "pending")).toBe(true);
  });

  it("is ready only when all nine record rows are verified and all five gate items are signed", () => {
    const report = evaluateLaunchGate(document(VERIFIED, SIGNED));
    expect(report).toEqual({ ready: true, blockers: [] });
  });

  it.each(GATE_ITEMS)("is blocked when only '%s' is still pending", (pending) => {
    const gate = { ...SIGNED, [pending]: ["Pending", "Pending"] as [string, string] };
    const report = evaluateLaunchGate(document(VERIFIED, gate));
    expect(report.ready).toBe(false);
    expect(items(report)).toEqual([pending]);
  });

  it.each(Object.keys(RECORD_TARGETS))("is blocked when only '%s' is still pending", (pending) => {
    const report = evaluateLaunchGate(document({ ...VERIFIED, [pending]: "Pending" }, SIGNED));
    expect(report.ready).toBe(false);
    expect(items(report)).toEqual([pending]);
  });

  it("does not take the owner's word for the record: a Done gate row cannot clear a pending row", () => {
    const report = evaluateLaunchGate(document({ ...VERIFIED, Backups: "Pending" }, SIGNED));
    expect(report.ready).toBe(false);
  });

  it("fails closed when a section is missing, renamed, or the text is empty", () => {
    for (const text of ["", "# Security\n", document().replace("## Launch gate", "## Gate")]) {
      expect(evaluateLaunchGate(text).ready).toBe(false);
    }
    expect(items(evaluateLaunchGate(""))).toEqual(["Provider verification record", "Launch gate"]);
  });

  it("fails closed when a row is deleted from either table", () => {
    const text = document(VERIFIED, SIGNED);
    const noBackups = text.replace(/^\| Backups .*\n/m, "");
    expect(items(evaluateLaunchGate(noBackups))).toEqual(["Backups"]);
    const noSignOff = text.replace(/^\| Owner sign-off .*\n/m, "");
    expect(items(evaluateLaunchGate(noSignOff))).toEqual(["Owner sign-off"]);
    expect(evaluateLaunchGate(noBackups).blockers[0]?.reason).toBe("row missing from the record");
    expect(evaluateLaunchGate(noSignOff).blockers[0]?.reason).toBe(
      "row missing from the launch gate",
    );
  });

  it("blocks a row that the specification does not have", () => {
    const text = document(VERIFIED, SIGNED).replace(
      "\n## Launch gate",
      "| Extra | anything | 2026-12-20 ok |\n\n## Launch gate",
    );
    const report = evaluateLaunchGate(text);
    expect(report.blockers).toEqual([{ item: "Extra", reason: "not a row of the specification" }]);
  });

  it("parses the tables, ignoring the header and separator rows", () => {
    const text = document(VERIFIED, SIGNED);
    expect(parseProviderRecord(text)).toHaveLength(9);
    expect(parseLaunchGate(text)).toHaveLength(5);
    expect(parseProviderRecord("none")).toBeNull();
    expect(parseLaunchGate("none")).toBeNull();
    expect(parseProviderRecord("\n## Provider verification record\n\n| a |\n")).toEqual([
      { item: "a", target: "", verified: "" },
    ]);
    expect(parseLaunchGate("\n## Launch gate\n\n| a |\n")).toEqual([
      { item: "a", status: "", signed: "" },
    ]);
    expect(parseLaunchGate("\n## Launch gate\n\n|\n")).toEqual([
      { item: "", status: "", signed: "" },
    ]);
  });
});

describe("REQ-027 AC-01 AC-03 a verified value has to match its target and carry a date", () => {
  const row = (item: string, verified: string) => ({
    item,
    target: RECORD_TARGETS[item] as string,
    verified,
  });

  it("accepts the verified examples", () => {
    for (const [item, verified] of Object.entries(VERIFIED)) {
      expect(recordProblem(row(item, verified)), item).toBeNull();
    }
  });

  it("rejects a value without a date, in every row", () => {
    for (const item of Object.keys(RECORD_TARGETS)) {
      expect(recordProblem(row(item, "looks fine")), item).toBe(
        "no verification date (YYYY-MM-DD)",
      );
      expect(recordProblem(row(item, "20/12/2026")), item).toMatch(/no verification date/);
    }
  });

  it("rejects a region that is not the target", () => {
    expect(recordProblem(row("Supabase region", "us-east-1, 2026-12-20"))).toBe(
      "verified value does not name eu-central-1",
    );
    expect(recordProblem(row("Vercel function region", "iad1, 2026-12-20"))).toBe(
      "verified value does not name fra1",
    );
    expect(recordProblem(row("Resend region", "us-east-1, 2026-12-20"))).toBe(
      "verified value does not name eu-west-1",
    );
    expect(recordProblem(row("Sentry data region", "sentry.io, 2026-12-20"))).toBe(
      "verified value does not name de.sentry.io",
    );
  });

  it("rejects a backup record that does not say encrypted and EU", () => {
    const problem = "verified value must state that the dump is encrypted and stored in the EU";
    expect(recordProblem(row("Backups", "2026-12-20 dump stored in EU"))).toBe(problem);
    expect(recordProblem(row("Backups", "2026-12-20 encrypted dump stored in US"))).toBe(problem);
    expect(recordProblem(row("Backups", "2026-12-20 encrypted dump, EU"))).toBeNull();
  });

  it("rejects a keep-alive record that does not name the job", () => {
    expect(recordProblem(row("Supabase inactivity pause", "2026-12-20 ok"))).toBe(
      "verified value does not name the keep-alive job",
    );
  });

  it("rejects a free-tier record that leaves a provider out, and says which", () => {
    expect(recordProblem(row("Free-tier limits", "2026-12-20 Vercel, Supabase"))).toBe(
      "no limits recorded for Resend, Sentry",
    );
  });

  it("rejects a changed target, so the bar cannot be lowered by editing it", () => {
    expect(
      recordProblem({
        item: "Supabase region",
        target: "`us-east-1`",
        verified: "us-east-1, 2026-12-20",
      }),
    ).toBe("the target was changed");
  });
});

describe("REQ-027 AC-04 the owner's sign-off", () => {
  it("needs Done and a date", () => {
    expect(gateProblem({ item: "x", status: "Done", signed: "2026-12-21" })).toBeNull();
    expect(gateProblem({ item: "x", status: "Done", signed: "Pending" })).toBe(
      "marked Done without a sign-off date (YYYY-MM-DD)",
    );
    expect(gateProblem({ item: "x", status: "Pending", signed: "2026-12-21" })).toBe("pending");
    expect(gateProblem({ item: "x", status: "Ready", signed: "2026-12-21" })).toBe(
      'status must be Pending or Done, not "Ready"',
    );
  });
});

describe("REQ-027 the report", () => {
  it("lists every blocker when blocked", () => {
    const text = renderLaunchGate(evaluateLaunchGate(document()));
    expect(text).toContain("BLOCKED: 14 item(s)");
    expect(text).toContain("- Backups: pending");
    expect(text).toContain("- Owner sign-off: pending");
  });

  it("says ready only when nothing blocks", () => {
    const text = renderLaunchGate(evaluateLaunchGate(document(VERIFIED, SIGNED)));
    expect(text).toContain("Ready:");
    expect(text).not.toContain("BLOCKED");
  });
});
