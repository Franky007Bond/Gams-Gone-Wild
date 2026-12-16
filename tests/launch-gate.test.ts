// REQ-027 (SC-015, SC-017, with SC-020): the provider verification record, the encrypted-transport
// rule, the backup and keep-alive evidence, and the launch gate, checked against the repository as
// it is. The unit tests of the rules themselves are in tests/launch-gate-rules.test.ts and
// src/server/security/transport.test.ts. Test names start with the acceptance criterion (AC-01 ...
// AC-05) they verify. What only the owner can supply (the dated provider evidence, the signed gate)
// stays Pending in _docs/SECURITY.md until the owner fills it; these tests then hold the filled
// values to the same rules.
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GATE_ITEMS,
  RECORD_TARGETS,
  evaluateLaunchGate,
  gateProblem,
  parseLaunchGate,
  parseProviderRecord,
  recordProblem,
} from "./verification/launch-gate";
import { read, ROOT } from "./verification/matrix";

const security = read("_docs/SECURITY.md");
const record = parseProviderRecord(security) ?? [];
const gate = parseLaunchGate(security) ?? [];

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(ROOT, path)).isDirectory() ? walk(path) : [path];
  });
}
const SOURCE = walk("src").filter((p) => /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p));
const code = (path: string) =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\w])\/\/.*$/gm, "$1");

describe("AC-01 SC-015 the provider verification record", () => {
  it("AC-01 SC-015 has the nine rows and the fixed EU targets, in the specified order", () => {
    expect(record.map((row) => row.item)).toEqual(Object.keys(RECORD_TARGETS));
    for (const row of record) expect(row.target, row.item).toBe(RECORD_TARGETS[row.item]);
  });

  it("AC-01 SC-015 every row is still pending or holds a dated value that matches its target", () => {
    for (const row of record) {
      if (row.verified === "Pending") continue;
      expect(recordProblem(row), `${row.item}: "${row.verified}"`).toBeNull();
    }
  });

  it("AC-01 SC-015 the architecture and the record name the same regions", () => {
    const architecture = read("_docs/ARCHITECTURE.md");
    for (const region of ["fra1", "eu-central-1", "eu-west-1", "de.sentry.io"]) {
      expect(architecture, region).toContain(region);
      expect(security, region).toContain(region);
    }
  });
});

describe("AC-02 SC-015 pinned SDKs and no provider outside the EU", () => {
  it("AC-02 SC-015 each provider SDK has an exact version in pnpm-lock.yaml", () => {
    const lock = read("pnpm-lock.yaml");
    const importer = lock.slice(lock.indexOf("importers:"), lock.indexOf("\npackages:"));
    for (const name of ["resend", "'@supabase/ssr'", "'@supabase/supabase-js'"]) {
      const match = importer.match(
        new RegExp(`      ${name}:\\n {8}specifier: [^\\n]+\\n {8}version: (\\d+\\.\\d+\\.\\d+)`),
      );
      expect(match, `${name} has an exact version in the lockfile`).not.toBeNull();
    }
  });

  it("AC-02 SC-015 no dependency belongs to a provider the architecture does not name", () => {
    const manifest = JSON.parse(read("package.json")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
    const banned =
      /^(@sentry\/|@vercel\/(analytics|speed-insights)|@vercel\/kv|@vercel\/postgres|plausible|posthog|mixpanel|@segment|analytics$|@amplitude|logrocket|@datadog|newrelic|@logtail|firebase|@aws-sdk\/|@google-analytics|react-ga|@sendgrid|nodemailer|postmark|mailgun|@mailchimp|stripe|@clerk|@auth0|next-auth|@auth\/)/;
    expect(names.filter((name) => banned.test(name))).toEqual([]);
  });

  it("AC-02 SC-015 the only hosts the server code calls are YouTube's embed check and the EU Sentry host", () => {
    const hosts = new Set<string>();
    for (const path of SOURCE) {
      for (const [, host] of code(path).matchAll(/https:\/\/([A-Za-z0-9.-]+)/g)) {
        hosts.add(host as string);
      }
    }
    const allowed = new Set([
      "www.youtube.com", // oEmbed title lookup and watch links; carries a public video URL only
      "www.youtube-nocookie.com", // embed host named in the link allow list
    ]);
    // `${dsn.host}` is the Sentry address; the adapter accepts only *.de.sentry.io (sentry.test.ts).
    expect([...hosts].filter((host) => !allowed.has(host))).toEqual([]);
    expect(code("src/server/adapters/sentry.ts")).toMatch(/\.de\.sentry\.io/);
    // Reads every source file synchronously; on a loaded machine 5 s is not enough.
  }, 30_000);

  it("AC-02 SC-015 Resend is reached only through its SDK; no source file names another email or storage provider", () => {
    const providers =
      /sendgrid|mailgun|postmark|amazonaws|googleapis|storage\.google|blob\.core\.windows|cloudflare|digitalocean|backblaze/i;
    for (const path of SOURCE) expect(code(path), path).not.toMatch(providers);
  });
});

describe("AC-03 SC-015 the Vercel region, the daily keep-alive, and the weekly dump", () => {
  const vercel = JSON.parse(read("vercel.json")) as {
    regions?: string[];
    crons: { path: string; schedule: string }[];
  };

  it("AC-01 AC-03 SC-015 Vercel functions run in fra1 and nowhere else", () => {
    expect(vercel.regions).toEqual(["fra1"]);
  });

  it("AC-03 SC-015 the keep-alive job runs once a day and the recap once a week", () => {
    const keepAlive = vercel.crons.find((cron) => cron.path === "/api/cron/keep-alive");
    expect(keepAlive?.schedule).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
    const recap = vercel.crons.find((cron) => cron.path === "/api/cron/weekly-recap");
    expect(recap?.schedule).toMatch(/^\d{1,2} \d{1,2} \* \* [0-6]$/);
  });

  it("AC-03 SC-015 the keep-alive and backup rows are pending or carry the evidence the rule asks for", () => {
    for (const item of ["Supabase inactivity pause", "Backups"]) {
      const row = record.find((candidate) => candidate.item === item);
      expect(row, item).toBeDefined();
      if (row?.verified !== "Pending") expect(recordProblem(row!), item).toBeNull();
    }
  });

  it("AC-03 SC-015 the specification says what a backup record must state", () => {
    expect(security).toMatch(/the Backups row that the dump is encrypted and where in the EU/);
  });
});

describe("AC-04 SC-015 production launch is blocked while any gate is pending", () => {
  it("AC-04 SC-015 the launch gate has the five items AGENTS.md lists, in order", () => {
    expect(gate.map((row) => row.item)).toEqual([...GATE_ITEMS]);
    const agents = read("AGENTS.md");
    for (const needle of ["SC-015 provider verification record", "privacy note", "OD-010"]) {
      expect(agents, needle).toContain(needle);
    }
    expect(agents).toMatch(/launch content present \(FR-7\.17, FR-8\.8\)/);
    expect(agents).toMatch(/pre-launch fact check done \(OQ-3\)/);
  });

  it("AC-04 SC-015 the gate is not ready while any record row or gate row is pending, or any row is unsigned", () => {
    const pending =
      record.some((row) => row.verified === "Pending") ||
      gate.some((row) => row.status !== "Done" || gateProblem(row) !== null);
    expect(evaluateLaunchGate(security).ready).toBe(!pending && gate.length > 0);
  });

  it("AC-04 SC-015 the owner's sign-off is not accepted ahead of the items it covers", () => {
    const signOff = gate.find((row) => row.item === "Owner sign-off");
    const others = gate.filter((row) => row.item !== "Owner sign-off");
    if (signOff?.status === "Done") {
      expect(
        others.every((row) => row.status === "Done"),
        "sign-off before the other items",
      ).toBe(true);
      expect(record.every((row) => row.verified !== "Pending")).toBe(true);
    }
  });

  it("AC-04 SC-015 `pnpm launch:check` exits 1 while launch is blocked and 0 only when it is ready", () => {
    const ready = evaluateLaunchGate(security).ready;
    const run = spawnSync(process.execPath, ["scripts/launch-check.ts"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(run.status).toBe(ready ? 0 : 1);
    expect(run.stdout).toContain(ready ? "Ready:" : "BLOCKED:");
    expect(JSON.parse(read("package.json")).scripts["launch:check"]).toBe(
      "node scripts/launch-check.ts",
    );
  });

  it("AC-04 SC-015 the CI report never hides the list and never fails a pull request", () => {
    const run = spawnSync(process.execPath, ["scripts/launch-check.ts", "--report"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(evaluateLaunchGate(security).ready ? "Ready:" : "BLOCKED:");
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toMatch(/run: node scripts\/launch-check\.ts --report >> "\$GITHUB_STEP_SUMMARY"/);
    // The launch gate is a report in CI, never one of the jobs merging waits for: the project can
    // merge while launch is still blocked, and only launch is blocked.
    expect(ci.match(/needs: \[([^\]]+)\]/)?.[1]).not.toMatch(/launch/);
  });
});

describe("AC-05 SC-017 encrypted transport in production", () => {
  it("AC-05 SC-017 every server read of a provider or site address is checked for https", () => {
    const readers = SOURCE.filter((p) => /env\.(SUPABASE_URL|SITE_URL)\b/.test(code(p))).sort();
    expect(readers).toEqual([
      "src/server/adapters/supabase-access.ts",
      "src/server/adapters/supabase-admin.ts",
      "src/server/adapters/supabase-session.ts",
      "src/server/recap/commands.ts",
    ]);
    for (const path of readers) expect(code(path), path).toMatch(/requireEncryptedUrl\(/);
  });

  it("AC-05 SC-017 the transport check is the only place that decides a plain-http address is local", () => {
    const deciders = SOURCE.filter((p) => /isLocalUrl/.test(code(p))).sort();
    expect(deciders).toEqual(["src/server/security/transport.ts"]);
  });

  it("AC-05 SC-017 the browser is told to keep using https", () => {
    expect(read("src/server/security/headers.ts")).toContain("Strict-Transport-Security");
    expect(read("next.config.ts")).toContain("securityHeaderRules");
  });
});
