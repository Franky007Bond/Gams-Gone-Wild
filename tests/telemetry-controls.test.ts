// REQ-026 (SC-006, SC-007, SC-014, with SC-003, SC-004, SC-017): the shared controls of analytics,
// error monitoring, email, and the scheduled jobs, checked together. The per-feature tests (events,
// error-report, sentry, resend, jobs, recap) check one unit each. These tests run hostile input
// through the real chain, from the HTTP handler or the browser report down to the bytes that would
// leave for the provider, with doubles only for the database, the email provider, and `fetch`, and
// then scan the whole repository so a feature added later is held to the same rules. Test names
// start with the acceptance criterion they verify (AC-01 ... AC-05).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { buildErrorReport } from "@/domain/error-report";
import type { ActivityRow } from "@/domain/records";
import type { EmailMessage } from "@/server/adapters";
import type { RecapStore } from "@/server/recap/service";

const ALICE = "11111111-1111-4111-8111-111111111111";
const CRON_SECRET = "c".repeat(48);
const UNSUBSCRIBE_SECRET = "u".repeat(48);
const DSN = "https://publickey123@o4501.ingest.de.sentry.io/987654";

// Everything a report or an event must never carry, whatever the error or caller said.
const PRIVATE_TEXT = [
  "alice@example.com",
  "Alice Alpine",
  "distance 18.4 km",
  "heart rate 171",
  "lat=47.4979 lon=11.0921",
  "postgres://svc:hunter2@db.internal/app",
  `Bearer ${CRON_SECRET}`,
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl",
];

// ---------------------------------------------------------------------------------------------
// Doubles for the three provider edges
// ---------------------------------------------------------------------------------------------

const sentEmails: EmailMessage[] = [];
const sentRecord = new Set<string>();
let emailAccepts = true;
let pingCalls = 0;
let storeWrites = 0;

const store = vi.hoisted(() => ({ current: null as unknown as RecapStore }));
const keepAlive = vi.hoisted(() => ({ ping: async () => {} }));

vi.mock("@/server/adapters/supabase-recap", () => ({ createRecapStore: () => store.current }));
vi.mock("@/server/adapters/supabase-keepalive", () => ({
  createKeepAliveStore: () => ({ ping: () => keepAlive.ping() }),
}));
vi.mock("@/server/adapters/resend", () => ({
  createResendEmailAdapter: () => ({
    kind: "email",
    send: async (message: EmailMessage) => {
      sentEmails.push(message);
      return emailAccepts;
    },
  }),
}));

import { GET as recapRoute } from "@/app/api/cron/weekly-recap/route";
import { GET as keepAliveRoute } from "@/app/api/cron/keep-alive/route";
import { recordBrowserEvent, recordEvent } from "@/server/analytics/events";
import {
  reportBrowserCrash,
  reportCrash,
  resetMonitorForTests,
} from "@/server/monitoring/commands";

function activity(userId: string, date: string): ActivityRow {
  return {
    id: `${userId}-${date}`,
    user_id: userId,
    activity_date: date,
    activity_type: "hiking_walking",
    duration_minutes: 90,
    distance_km: 8.5,
    elevation_gain_m: 600,
    effort: 6,
    notes: "private note",
    imported: false,
    only_totals: false,
    created_at: "2026-12-14T10:00:00Z",
    updated_at: "2026-12-14T10:00:00Z",
  } as ActivityRow;
}

function freshStore(): RecapStore {
  return {
    listOptedInMembers: async () => [{ id: ALICE, email: "alice@example.com" }],
    listOwnActivities: async () => [activity(ALICE, "2026-12-15")],
    listAstroLines: async () => ["Astro line"],
    setWeeklyEmail: async () => {
      storeWrites += 1;
    },
    listSentMemberIds: async (week) =>
      new Set(
        [...sentRecord]
          .filter((entry) => entry.startsWith(`${week.year}-${week.week}:`))
          .map((entry) => entry.split(":")[1]!),
      ),
    recordSent: async (userId, week) => {
      storeWrites += 1;
      sentRecord.add(`${week.year}-${week.week}:${userId}`);
    },
  };
}

/** Every request `fetch` was asked to make, as the provider would receive it. */
const outbound: { url: string; body: string; headers: Record<string, string> }[] = [];
let sentryAccepts = true;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
  vi.setSystemTime(new Date("2026-12-20T16:00:00Z"));
  vi.stubEnv("CRON_SECRET", CRON_SECRET);
  vi.stubEnv("UNSUBSCRIBE_SECRET", UNSUBSCRIBE_SECRET);
  vi.stubEnv("SITE_URL", "https://gams.example");
  vi.stubEnv("SENTRY_DSN", DSN);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string; headers: Record<string, string> }) => {
      outbound.push({ url, body: init.body, headers: init.headers });
      return { ok: sentryAccepts };
    }),
  );
  sentEmails.length = 0;
  sentRecord.clear();
  outbound.length = 0;
  emailAccepts = true;
  sentryAccepts = true;
  pingCalls = 0;
  storeWrites = 0;
  keepAlive.ping = async () => {
    pingCalls += 1;
  };
  store.current = freshStore();
  resetMonitorForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const call = (route: typeof recapRoute, headers: Record<string, string> = {}, query = "") =>
  route(new Request(`https://gams.example/api/cron/job${query}`, { headers }));

const GOOD = { authorization: `Bearer ${CRON_SECRET}` };

// ---------------------------------------------------------------------------------------------
// AC-01 analytics allowlist
// ---------------------------------------------------------------------------------------------

describe("AC-01 SC-006 only allowlisted events are counted, by name alone", () => {
  function counter() {
    const seen: string[][] = [];
    return {
      seen,
      make: () => ({
        increment: async (...args: string[]) => {
          seen.push(args);
        },
      }),
    };
  }

  it.each([
    ["an unknown event", "page_viewed"],
    ["a different case", "PAGE_VIEW"],
    ["a trailing space", "page_view "],
    ["a leading line break", "\npage_view"],
    ["a look-alike letter", "pаge_view"],
    ["an object property name", "constructor"],
    ["the prototype key", "__proto__"],
    ["a health term", "heart_rate"],
    ["an empty string", ""],
    ["a number", 1],
    ["null", null],
    ["a list holding a real name", ["page_view"]],
    ["an object that prints as a real name", { toString: () => "page_view" }],
    ["a boxed string", Object("page_view")],
  ])("refuses %s and touches no counter", async (_label, name) => {
    const { seen, make } = counter();
    expect(await recordEvent(name, make)).toBe(false);
    expect(seen).toEqual([]);
  });

  it("counts each allowlisted event once, with the name as the only argument", async () => {
    const { seen, make } = counter();
    for (const name of ANALYTICS_EVENT_NAMES) expect(await recordEvent(name, make)).toBe(true);
    expect(seen).toEqual(ANALYTICS_EVENT_NAMES.map((name) => [name]));
  });

  it.each([
    ["a user id", { event: "page_view", userId: ALICE }],
    ["a health value", { event: "import_error", heartRate: 171 }],
    ["raw import data", { event: "import_error", file: "<gpx>…</gpx>" }],
    ["a page address", { event: "page_view", path: "/log?distance=18.4" }],
    ["an inherited field", Object.assign(Object.create({ userId: ALICE }), { event: "page_view" })],
    [
      "a class instance",
      new (class Report {
        event = "page_view";
      })(),
    ],
    ["a list", ["page_view"]],
    ["a bare name", "page_view"],
    ["an event the server counts itself", { event: "activity_saved_manual" }],
  ])("refuses a browser report with %s whole, counting nothing", async (_label, report) => {
    const { seen, make } = counter();
    expect(await recordBrowserEvent(report, make)).toBe(false);
    expect(seen).toEqual([]);
  });

  it("counts a clean browser report and passes the name only", async () => {
    const { seen, make } = counter();
    expect(await recordBrowserEvent({ event: "page_view" }, make)).toBe(true);
    expect(seen).toEqual([["page_view"]]);
  });
});

// ---------------------------------------------------------------------------------------------
// AC-02 redaction and alerting
// ---------------------------------------------------------------------------------------------

describe("AC-02 SC-007 reports are redacted and reach the configured alert path", () => {
  function hostileError(): Error {
    const error = new TypeError(PRIVATE_TEXT.join(" | "));
    error.name = "AliceAlpineError alice@example.com";
    error.stack = [
      `${error.name}: ${PRIVATE_TEXT.join(" | ")}`,
      "    at importGpx (C:\\Users\\alice@example.com\\Desktop\\run 18.4 km.gpx:12:5)",
      "    at async handler (/srv/app/.next/server/chunks/app.js?token=abc123:3:9)",
      `    at Bearer ${CRON_SECRET} (/srv/app/log.ts:1:1)`,
      "    at ok (/srv/app/src/ok.ts:7:3)",
    ].join("\n");
    Object.assign(error, {
      cause: new Error(PRIVATE_TEXT.join(" ")),
      row: { distance_km: 18.4, user_id: ALICE },
      request: { headers: { cookie: "sb-session=abc", authorization: `Bearer ${CRON_SECRET}` } },
    });
    return error;
  }

  /** Everything handed to the network for the one report, plus the envelope's event. */
  function sentReport() {
    expect(outbound).toHaveLength(1);
    const [header, item, event] = outbound[0]!.body.split("\n").map((line) => JSON.parse(line));
    return { request: outbound[0]!, header, item, event, wire: JSON.stringify(outbound[0]) };
  }

  function expectClean(wire: string) {
    for (const text of PRIVATE_TEXT) expect(wire).not.toContain(text);
    for (const part of ["alice", "Alice", "18.4", "hunter2", "sb-session", "token=abc123"]) {
      expect(wire).not.toContain(part);
    }
    expect(wire).not.toContain(CRON_SECRET);
    expect(wire).not.toContain(UNSUBSCRIBE_SECRET);
    expect(wire).not.toContain(ALICE);
  }

  it("a server crash with a hostile error leaves as category, kind, and code places only", async () => {
    expect(await reportCrash(hostileError())).toBe(true);
    const { request, event, wire } = sentReport();
    expectClean(wire);
    expect(event.tags).toEqual({ category: "crash" });
    expect(event.exception.values[0]).toMatchObject({
      type: "Error",
      value: "The app crashed on the server",
    });
    expect(Object.keys(event).sort()).toEqual(
      ["environment", "event_id", "exception", "level", "platform", "tags", "timestamp"].sort(),
    );
    expect(request.url).toBe("https://o4501.ingest.de.sentry.io/api/987654/envelope/");
  });

  it("browser-triggered crash and import reports carry the category and nothing else", async () => {
    expect(await reportBrowserCrash()).toBe(true);
    expect(outbound).toHaveLength(1);
    const first = JSON.parse(outbound[0]!.body.split("\n")[2]!);
    expect(first.tags).toEqual({ category: "client_crash" });
    expect(first.exception.values[0]).not.toHaveProperty("stacktrace");
  });

  it("a recap that failed for every member is reported with counts and no member detail", async () => {
    emailAccepts = false;
    const response = await call(recapRoute, GOOD);
    expect(response.status).toBe(200);
    const { event, wire } = sentReport();
    expectClean(wire);
    expect(event.tags).toEqual({ category: "recap_failed" });
    expect(event.extra).toEqual({ considered: 1, failed: 1 });
  });

  it("a recap that cannot start is reported redacted, answers with a fixed failure, and is not retried", async () => {
    store.current = {
      ...freshStore(),
      listOptedInMembers: async () => {
        throw new Error(PRIVATE_TEXT.join(" | "));
      },
    };
    const response = await call(recapRoute, GOOD);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, error: "failed" });
    expectClean(sentReport().wire);
    expect(sentEmails).toEqual([]);
  });

  it("a failed keep-alive is reported redacted and not retried", async () => {
    keepAlive.ping = async () => {
      pingCalls += 1;
      throw new Error(PRIVATE_TEXT.join(" | "));
    };
    const response = await call(keepAliveRoute, GOOD);
    expect(response.status).toBe(500);
    expect(pingCalls).toBe(1);
    expectClean(sentReport().wire);
  });

  it("no report or response carries the server secrets, even when Sentry refuses it", async () => {
    sentryAccepts = false;
    emailAccepts = false;
    const response = await call(recapRoute, GOOD);
    const text = await response.text();
    expect(text).not.toMatch(/secret|bearer|dsn|sentry|publickey/i);
    expect(outbound).toHaveLength(1);
    expect(outbound[0]!.body).not.toContain(CRON_SECRET);
    expect(outbound[0]!.body).not.toContain(UNSUBSCRIBE_SECRET);
  });

  it("a report is built from fixed fields even when reading the error throws", () => {
    const booby = new Error("alice@example.com");
    Object.defineProperty(booby, "stack", {
      get() {
        throw new Error("alice@example.com");
      },
    });
    const noName = { message: "alice@example.com", name: "alice@example.com" };
    for (const error of [booby, noName, "alice@example.com", 18.4, null, undefined]) {
      let report;
      try {
        report = buildErrorReport({ category: "crash", error });
      } catch {
        continue; // the monitor swallows this (see the next test)
      }
      expect(JSON.stringify(report)).not.toMatch(/alice|18\.4/);
    }
  });

  it("an error that explodes while it is read never reaches the member", async () => {
    const booby = new Error("alice@example.com");
    Object.defineProperty(booby, "stack", {
      get() {
        throw new Error("alice@example.com");
      },
    });
    await expect(reportCrash(booby)).resolves.toBe(false);
    expect(outbound).toEqual([]);
  });

  it("without a configured DSN nothing is sent and nothing throws", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    await expect(reportCrash(new Error("x"))).resolves.toBe(false);
    expect(outbound).toEqual([]);
  });

  it("a DSN outside the EU region receives no report", async () => {
    vi.stubEnv("SENTRY_DSN", "https://k@o1.ingest.us.sentry.io/1");
    resetMonitorForTests();
    await expect(reportCrash(new Error("x"))).resolves.toBe(false);
    expect(outbound).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// AC-03 scheduled-request security
// ---------------------------------------------------------------------------------------------

describe("AC-03 SC-014 a scheduled request fails closed and the recap is idempotent", () => {
  const MISSING = {};
  const HOSTILE: [string, Record<string, string>, string][] = [
    ["no header", MISSING, ""],
    ["the secret in the query string", MISSING, `?secret=${CRON_SECRET}`],
    ["the secret as CRON_SECRET in the query", MISSING, `?CRON_SECRET=${CRON_SECRET}`],
    ["the Vercel cron marker alone", { "x-vercel-cron": "1" }, ""],
    ["a forged user agent alone", { "user-agent": "vercel-cron/1.0" }, ""],
    ["the secret in another header", { "x-cron-secret": CRON_SECRET }, ""],
    ["the secret without the scheme", { authorization: CRON_SECRET }, ""],
    ["a wrong secret", { authorization: `Bearer ${"d".repeat(48)}` }, ""],
    ["a lower-case scheme", { authorization: `bearer ${CRON_SECRET}` }, ""],
    ["the Basic scheme", { authorization: `Basic ${CRON_SECRET}` }, ""],
    ["the secret with one more character", { authorization: `Bearer ${CRON_SECRET}x` }, ""],
    [
      "the secret with one character fewer",
      { authorization: `Bearer ${CRON_SECRET.slice(1)}` },
      "",
    ],
    [
      "the secret sent twice",
      { authorization: `Bearer ${CRON_SECRET}, Bearer ${CRON_SECRET}` },
      "",
    ],
    ["the Token scheme", { authorization: `Token ${CRON_SECRET}` }, ""],
  ];

  it.each(HOSTILE)(
    "refuses %s with the same answer and no side effect",
    async (_label, headers, query) => {
      const refusal = { ok: false, error: "unauthorized" };
      for (const route of [recapRoute, keepAliveRoute]) {
        const response = await call(route, headers, query);
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual(refusal);
        expect(response.headers.get("cache-control")).toBe("no-store");
      }
      expect(sentEmails).toEqual([]);
      expect(pingCalls).toBe(0);
      expect(storeWrites).toBe(0);
      expect(outbound).toEqual([]);
    },
  );

  it("refuses every call when the server has no secret or a short one, even the matching one", async () => {
    for (const secret of ["", "short-secret"]) {
      vi.stubEnv("CRON_SECRET", secret);
      for (const header of [`Bearer ${secret}`, "Bearer ", ""]) {
        const response = await call(recapRoute, { authorization: header });
        expect(response.status).toBe(401);
      }
    }
    expect(sentEmails).toEqual([]);
  });

  it("answers with the same body and status whichever part of the header was wrong", async () => {
    const answers = await Promise.all(
      HOSTILE.map(async ([, headers, query]) => {
        const response = await call(recapRoute, headers, query);
        return JSON.stringify([response.status, await response.json()]);
      }),
    );
    expect(new Set(answers).size).toBe(1);
  });

  it("answers an unauthorized call before it reads anything from the database or the provider", async () => {
    store.current = new Proxy(freshStore(), {
      get() {
        throw new Error("the store was touched");
      },
    });
    const response = await call(recapRoute, { authorization: "Bearer wrong" });
    expect(response.status).toBe(401);
  });

  it("a valid call sends each opted-in member one email, and a replay of the same request sends none", async () => {
    const first = await call(recapRoute, GOOD);
    expect(await first.json()).toEqual({ ok: true, considered: 1, sent: 1, skipped: 0, failed: 0 });
    expect(sentEmails).toHaveLength(1);

    const replay = await call(recapRoute, GOOD);
    expect(await replay.json()).toEqual({
      ok: true,
      considered: 1,
      sent: 0,
      skipped: 1,
      failed: 0,
    });
    expect(sentEmails).toHaveLength(1);
  });

  it("the same member and week always carry the same provider idempotency key; the next week a new one", async () => {
    await call(recapRoute, GOOD);
    sentRecord.clear(); // the record was lost; the provider key must still stop a duplicate
    await call(recapRoute, GOOD);
    expect(sentEmails).toHaveLength(2);
    expect(sentEmails[0]!.idempotencyKey).toBeTruthy();
    expect(sentEmails[1]!.idempotencyKey).toBe(sentEmails[0]!.idempotencyKey);

    sentRecord.clear();
    vi.setSystemTime(new Date("2026-12-27T16:00:00Z"));
    await call(recapRoute, GOOD);
    expect(sentEmails[2]!.idempotencyKey).not.toBe(sentEmails[0]!.idempotencyKey);
    expect(sentEmails[0]!.idempotencyKey).not.toContain("alice");
  });

  it("a send the provider refused is not retried, not recorded, and reported once", async () => {
    emailAccepts = false;
    await call(recapRoute, GOOD);
    expect(sentEmails).toHaveLength(1);
    expect(sentRecord.size).toBe(0);
    expect(outbound).toHaveLength(1);
    await vi.runAllTimersAsync();
    expect(sentEmails).toHaveLength(1);
  });

  it("the email holds only the member's own aggregates and no other member's data", async () => {
    await call(recapRoute, GOOD);
    const message = sentEmails[0]!;
    expect(message.to).toBe("alice@example.com");
    const all = `${message.subject}\n${message.text}\n${message.html}`;
    expect(all).not.toContain("private note");
    expect(all).not.toContain(CRON_SECRET);
    expect(all).not.toContain(UNSUBSCRIBE_SECRET);
    expect(message.unsubscribeUrl).toMatch(/^https:\/\/gams\.example\//);
  });
});

// ---------------------------------------------------------------------------------------------
// AC-04 keep-alive is read-only
// ---------------------------------------------------------------------------------------------

describe("AC-04 SC-014 a valid keep-alive call changes no application data", () => {
  it("makes one read, writes nothing, sends nothing, and returns a fixed answer", async () => {
    const response = await call(keepAliveRoute, GOOD);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(pingCalls).toBe(1);
    expect(storeWrites).toBe(0);
    expect(sentEmails).toEqual([]);
    expect(outbound).toEqual([]);
  });

  it("calling it repeatedly changes nothing either", async () => {
    for (let i = 0; i < 3; i++) await call(keepAliveRoute, GOOD);
    expect(pingCalls).toBe(3);
    expect(storeWrites).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Repository-wide scans (AC-01 ... AC-05)
// ---------------------------------------------------------------------------------------------

const ROOT = process.cwd();
const cache = new Map<string, string>();
const read = (path: string) => {
  if (!cache.has(path)) cache.set(path, readFileSync(join(ROOT, path), "utf8"));
  return cache.get(path) as string;
};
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
const CLIENT = SOURCE.filter((p) => /^\s*["']use client["']/m.test(read(p)));

const SERVER_SECRETS = [
  "CRON_SECRET",
  "UNSUBSCRIBE_SECRET",
  "RESEND_API_KEY",
  "SENTRY_DSN",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_ANON_KEY",
];

describe("AC-01 SC-006 the counter has one door", () => {
  it("only the event boundary imports the counter adapter", () => {
    const users = SOURCE.filter((p) => /supabase-events/.test(code(p)));
    expect(users.sort()).toEqual(["src/server/analytics/events.ts"]);
  });

  it("nothing outside the event boundary calls record_event or writes the counter table", () => {
    const writers = SOURCE.filter((p) => /record_event|analytics_events/.test(code(p)));
    expect(writers.sort()).toEqual(["src/server/adapters/supabase-events.ts"]);
  });

  it("no analytics cookie or browser storage is written anywhere in the source", () => {
    for (const path of SOURCE) {
      expect(code(path), path).not.toMatch(/\b(localStorage|sessionStorage|indexedDB)\b/);
    }
    const analyticsFiles = SOURCE.filter((p) =>
      /^src\/(server\/analytics\/|ui\/analytics\/|domain\/(usage|analytics-events)|server\/adapters\/supabase-(events|usage))/.test(
        p,
      ),
    );
    expect(analyticsFiles.length).toBeGreaterThan(4);
    for (const path of analyticsFiles) {
      expect(code(path), path).not.toMatch(/document\.cookie|\.cookies\.set\(|Set-Cookie/i);
    }
  });
});

describe("AC-02 SC-007 reporting has one door and no side channel", () => {
  it("only the Sentry adapter knows the provider; only the monitoring commands build it", () => {
    expect(SOURCE.filter((p) => /SENTRY_DSN/.test(code(p))).sort()).toEqual([
      "src/server/adapters/sentry.ts",
    ]);
    expect(SOURCE.filter((p) => /adapters\/sentry/.test(code(p))).sort()).toEqual([
      "src/server/monitoring/commands.ts",
    ]);
  });

  it("no server job, report, or counter code logs to the console", () => {
    const watched = SOURCE.filter((p) =>
      /^src\/(server\/(jobs|monitoring|recap|analytics)|app\/api\/cron|domain\/(error-report|usage))/.test(
        p,
      ),
    );
    expect(watched.length).toBeGreaterThan(8);
    for (const path of watched) expect(code(path), path).not.toMatch(/console\.\w+/);
  });

  it("the report shape has no field for a message, request, user, address, or file name", () => {
    const shape = code("src/domain/error-report.ts");
    const report = /export interface ErrorReport \{([\s\S]*?)\n\}/.exec(shape)?.[1] ?? "";
    expect([...report.matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1])).toEqual([
      "category",
      "errorType",
      "frames",
      "counts",
    ]);
  });
});

describe("AC-03 SC-004 SC-014 the trigger check is the single, constant-time gate", () => {
  it("compares the bearer secret only with timingSafeEqual and never with an ordinary operator", () => {
    const auth = code("src/server/jobs/auth.ts");
    expect(auth).toMatch(/timingSafeEqual\(/);
    const compared =
      /\b\w*(secret|token|signature)\w*\s*[!=]==?\s*\w*(secret|token|signature|given|expected|digest|header|authorization)\w*/i;
    expect(auth).not.toMatch(compared);
    expect(auth).not.toMatch(/\.(startsWith|endsWith|includes|indexOf|localeCompare)\(/);
    for (const path of SOURCE.filter((p) => /src\/server\/(jobs|recap)\//.test(p))) {
      expect(code(path), path).not.toMatch(compared);
    }
  });

  it("every cron Route Handler reads the header only and exports GET only", () => {
    for (const path of walk("src/app/api").filter((p) => /route\.ts$/.test(p))) {
      const body = code(path);
      expect(body, path).toMatch(/headers\.get\("authorization"\)/);
      expect(body, path).not.toMatch(/searchParams|request\.url|nextUrl|process\.env|cookies\(/);
      expect(body, path).not.toMatch(
        /export (async )?function (POST|PUT|PATCH|DELETE|HEAD|OPTIONS)/,
      );
      expect(body, path).not.toMatch(/export const (POST|PUT|PATCH|DELETE|HEAD|OPTIONS)/);
    }
  });

  it("no route outside the cron folder triggers a recap or a keep-alive", () => {
    const triggers = SOURCE.filter((p) =>
      /runWeeklyRecap|handleWeeklyRecapRequest|runKeepAlive|handleKeepAliveRequest/.test(code(p)),
    );
    expect(triggers.sort()).toEqual([
      "src/app/api/cron/keep-alive/route.ts",
      "src/app/api/cron/weekly-recap/route.ts",
      "src/server/jobs/commands.ts",
      "src/server/jobs/keep-alive.ts",
      "src/server/recap/commands.ts",
    ]);
  });

  it("the recap sender always passes an idempotency key and writes the sent record only after acceptance", () => {
    const service = code("src/server/recap/service.ts");
    expect(service).toMatch(/idempotencyKey/);
    const send = service.indexOf("deps.email.send(");
    const record = service.indexOf("deps.store.recordSent(");
    expect(send).toBeGreaterThan(-1);
    expect(record).toBeGreaterThan(send);
    expect(service).not.toMatch(/\bretry|attempts?\b|for \(let \w+ = 0;[^)]*retries/i);
  });
});

describe("AC-05 SC-003 SC-004 SC-017 server-only credentials and encrypted transport", () => {
  it("no client component reads a server secret or any environment variable", () => {
    expect(CLIENT.length).toBeGreaterThan(5);
    for (const path of CLIENT) {
      const body = code(path);
      expect(body, path).not.toMatch(/process\.env/);
      for (const name of SERVER_SECRETS) expect(body, path).not.toContain(name);
    }
  });

  it("no server secret is named with a NEXT_PUBLIC_ prefix in source, examples, or deployment files", () => {
    const files = [...SOURCE, ".env.example", "vercel.json", "next.config.ts"];
    for (const path of files) {
      for (const name of SERVER_SECRETS) {
        expect(read(path), path).not.toContain(`NEXT_PUBLIC_${name}`);
      }
    }
    for (const line of read(".env.example").split("\n")) {
      if (/^[A-Z_]+=/.test(line)) {
        expect(line, line).not.toMatch(/^NEXT_PUBLIC_.*(SECRET|KEY|DSN|TOKEN)/);
        expect(line, line).toMatch(/=$/); // names only, never a value
      }
    }
  });

  it("every secret is read in one adapter or boundary and never from a shared module", () => {
    const readers = (name: string) =>
      SOURCE.filter((p) => new RegExp(`env\\.${name}\\b|env\\["${name}"\\]`).test(code(p))).sort();
    expect(readers("CRON_SECRET")).toEqual(["src/server/jobs/commands.ts"]);
    expect(readers("SENTRY_DSN")).toEqual(["src/server/adapters/sentry.ts"]);
    expect(readers("RESEND_API_KEY")).toEqual(["src/server/adapters/resend.ts"]);
    expect(readers("UNSUBSCRIBE_SECRET")).toEqual(["src/server/recap/commands.ts"]);
    expect(readers("SUPABASE_SERVICE_ROLE_KEY")).toEqual(["src/server/adapters/supabase-admin.ts"]);
  });

  it("every outbound request goes through an adapter and targets an https address", () => {
    const fetchers = SOURCE.filter((p) => /\bfetch\(/.test(code(p)));
    expect(fetchers).toEqual(["src/server/adapters/sentry.ts"]);
    const injected = SOURCE.filter((p) => /fetcher\(/.test(code(p)));
    expect(injected).toEqual(["src/server/adapters/youtube.ts"]);
    expect(code("src/server/adapters/youtube.ts")).toMatch(/"https:\/\/[a-z.]+\//);
    const sentry = code("src/server/adapters/sentry.ts");
    expect(sentry).toMatch(/https:\/\/\$\{dsn\.host\}/);
    expect(sentry).toMatch(/redirect: "error"/);
    expect(sentry).toMatch(/AbortSignal\.timeout/);
  });

  it("no source file contains a plain-http address, except the local-development carve-out", () => {
    for (const path of SOURCE) {
      const hits = [...code(path).matchAll(/["'`]http:\/\/([^"'`\s/:]*)/g)].map((m) => m[1]);
      for (const host of hits) {
        expect(["localhost", "127.0.0.1", "[::1]", ""], `${path}: http://${host}`).toContain(host);
      }
    }
  });

  it("no provider adapter can be pointed at a plain-http base address", () => {
    for (const path of ["src/server/adapters/sentry.ts", "src/server/adapters/resend.ts"]) {
      expect(code(path), path).not.toMatch(/baseUrl|BASE_URL|apiUrl|API_URL|endpoint:/i);
    }
    expect(read("src/server/security/transport.ts")).toMatch(/must use https/);
    for (const path of ["supabase-access", "supabase-admin"]) {
      expect(read(`src/server/adapters/${path}.ts`)).toMatch(/requireEncryptedUrl\(/);
    }
    expect(read("src/server/recap/commands.ts")).toMatch(/requireEncryptedUrl\(/);
  });
});
