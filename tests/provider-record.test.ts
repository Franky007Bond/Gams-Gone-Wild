import { describe, expect, it } from "vitest";
import { read } from "./verification/matrix";

// REQ-028 (SC-015): the provider verification record in _docs/SECURITY.md keeps its targets, and
// a row can only leave "Pending" with a dated value that matches the target. The owner fills the
// record before launch; these tests stop a silent edit of a target and a "verified" row that
// contradicts it. The launch gate that blocks production on pending rows is tests/launch-gate.test.ts
// (REQ-027); this file keeps its own reading of the table as an independent check on the shared one.

interface Row {
  item: string;
  target: string;
  verified: string;
}

const section = read("_docs/SECURITY.md").split("## Provider verification record")[1] as string;
const record: Row[] = section
  .split("\n## ")[0]!
  .split("\n")
  .filter((line) => line.startsWith("|") && !/^\|\s*(Item|-)/.test(line))
  .map((line) => {
    const [item = "", target = "", verified = ""] = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    return { item, target, verified };
  });

const TARGETS: Record<string, string> = {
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
const REGION_ROWS = ["Supabase region", "Vercel function region", "Resend region"];

describe("SC-015 provider verification record", () => {
  it("AC-01 SC-015 the record has the nine rows and the fixed EU targets", () => {
    expect(record.map((row) => row.item)).toEqual(Object.keys(TARGETS));
    for (const row of record) expect(row.target, row.item).toBe(TARGETS[row.item]);
  });

  it("AC-04 SC-015 a row is either Pending or carries a dated value", () => {
    for (const row of record) {
      const pending = row.verified === "Pending";
      const dated = /\d{4}-\d{2}-\d{2}/.test(row.verified);
      expect(pending || dated, `${row.item}: "${row.verified}"`).toBe(true);
    }
  });

  it("AC-01 SC-015 a verified region row names its target region, so a mismatch cannot pass", () => {
    for (const row of record.filter((r) => REGION_ROWS.includes(r.item))) {
      if (row.verified === "Pending") continue;
      expect(row.verified, row.item).toContain(row.target.replaceAll("`", ""));
    }
    const sentry = record.find((row) => row.item === "Sentry data region") as Row;
    if (sentry.verified !== "Pending") expect(sentry.verified).toContain("de.sentry.io");
  });

  it("AC-02 SC-015 the provider SDKs are pinned to an exact version by pnpm-lock.yaml", () => {
    const lock = read("pnpm-lock.yaml");
    const importer = lock.slice(lock.indexOf("importers:"), lock.indexOf("\npackages:"));
    for (const name of ["resend", "'@supabase/ssr'", "'@supabase/supabase-js'"]) {
      const match = importer.match(
        new RegExp(`      ${name}:\\n {8}specifier: [^\\n]+\\n {8}version: (\\d+\\.\\d+\\.\\d+)`),
      );
      expect(match, `${name} has an exact version in the lockfile`).not.toBeNull();
    }
  });

  it("AC-03 SC-015 the daily keep-alive job is configured", () => {
    const crons = (
      JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] }
    ).crons;
    const keepAlive = crons.find((cron) => cron.path === "/api/cron/keep-alive");
    expect(keepAlive?.schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });
});
