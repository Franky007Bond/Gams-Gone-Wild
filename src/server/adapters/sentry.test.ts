import { describe, expect, it, vi } from "vitest";
import { buildErrorReport, type ErrorReport } from "@/domain/error-report";
import {
  createMonitoringAdapter,
  createSentryMonitoringAdapter,
  parseSentryDsn,
  SENTRY_TIMEOUT_MS,
  type SendRequest,
} from "./sentry";

const DSN = "https://abc123publickey@o4501.ingest.de.sentry.io/987654";
const ENDPOINT = "https://o4501.ingest.de.sentry.io/api/987654/envelope/";

function setup(result: { ok: boolean } | Error = { ok: true }) {
  const send = vi.fn<SendRequest>(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  const adapter = createMonitoringAdapter({
    dsn: DSN,
    send,
    now: () => new Date("2026-12-15T10:00:00.000Z"),
    newId: () => "0123456789abcdef0123456789abcdef",
    environment: "production",
    timeoutMs: 1000,
  });
  return { send, adapter };
}

/** The three lines of the envelope, parsed. */
function envelope(send: ReturnType<typeof setup>["send"]) {
  const call = send.mock.calls[0]!;
  const [header, item, event] = call[1].body.split("\n").map((line) => JSON.parse(line));
  return { url: call[0], init: call[1], header, item, event };
}

const REPORT: ErrorReport = {
  category: "recap_failed",
  errorType: "TypeError",
  frames: [
    { function: "newest", file: "b.ts", line: 2 },
    { function: "oldest", file: "a.ts", line: 1 },
  ],
  counts: { considered: 9, failed: 1 },
};

describe("Sentry DSN check (SC-015)", () => {
  it("accepts an https address in the EU region", () => {
    expect(parseSentryDsn(DSN)).toEqual({
      publicKey: "abc123publickey",
      host: "o4501.ingest.de.sentry.io",
      projectId: "987654",
    });
    expect(parseSentryDsn("https://k@de.sentry.io/1")?.host).toBe("de.sentry.io");
  });

  it.each([
    ["not an address", "not a url"],
    ["a US region host", "https://k@o1.ingest.us.sentry.io/1"],
    ["the default region host", "https://k@o1.ingest.sentry.io/1"],
    ["a look-alike host", "https://k@o1.ingest.de.sentry.io.evil.example/1"],
    ["a host that only ends the same way", "https://k@evilde.sentry.io/1"],
    ["plain http", "http://k@o1.ingest.de.sentry.io/1"],
    ["a port", "https://k@o1.ingest.de.sentry.io:8443/1"],
    ["no key", "https://o1.ingest.de.sentry.io/1"],
    ["no project", "https://k@o1.ingest.de.sentry.io/"],
    ["a project that is not a number", "https://k@o1.ingest.de.sentry.io/abc"],
  ])("refuses %s", (_name, value) => {
    expect(parseSentryDsn(value)).toBeNull();
  });

  it("refuses to build an adapter for a DSN outside the EU region", () => {
    expect(() =>
      createMonitoringAdapter({
        dsn: "https://k@o1.ingest.us.sentry.io/1",
        send: vi.fn(),
        now: () => new Date(),
        newId: () => "x",
        environment: "production",
        timeoutMs: 1,
      }),
    ).toThrow(/EU region/);
  });
});

describe("Sentry monitoring adapter (REQ-020)", () => {
  it("sends one error-level event to the project's EU endpoint and reports acceptance", async () => {
    const { send, adapter } = setup();
    expect(adapter.kind).toBe("monitoring");
    expect(await adapter.report(REPORT)).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const { url, init, header, item, event } = envelope(send);
    expect(url).toBe(ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(init.headers["X-Sentry-Auth"]).toBe(
      "Sentry sentry_version=7, sentry_key=abc123publickey",
    );
    expect(header).toEqual({
      event_id: "0123456789abcdef0123456789abcdef",
      sent_at: "2026-12-15T10:00:00.000Z",
      dsn: DSN,
    });
    expect(item).toEqual({ type: "event" });
    expect(event.level).toBe("error");
    expect(event.environment).toBe("production");
    expect(event.timestamp).toBe(Date.parse("2026-12-15T10:00:00.000Z") / 1000);
    expect(event.tags).toEqual({ category: "recap_failed" });
    expect(event.extra).toEqual({ considered: 9, failed: 1 });
  });

  it("lists code places oldest first, as Sentry expects", async () => {
    const { send, adapter } = setup();
    await adapter.report(REPORT);
    const { event } = envelope(send);
    expect(event.exception.values[0].stacktrace.frames).toEqual([
      { function: "oldest", filename: "a.ts", lineno: 1 },
      { function: "newest", filename: "b.ts", lineno: 2 },
    ]);
    expect(event.fingerprint).toBeUndefined();
  });

  it("groups a report with no code places by its category and omits empty parts", async () => {
    const { send, adapter } = setup();
    await adapter.report({ category: "import_failed", errorType: "UnknownError", frames: [] });
    const { event } = envelope(send);
    expect(event.fingerprint).toEqual(["import_failed"]);
    expect(event.exception.values[0]).toEqual({
      type: "UnknownError",
      value: "A file could not be imported",
    });
    expect(event.extra).toBeUndefined();
  });

  it("AC-01 a representative crash, import failure, and recap failure carry no personal data", async () => {
    const secret = "alice@example.com 21.4 km 152 bpm gpx <trkpt lat='47.1'>";
    const stack = `Error: ${secret}\n    at save (/var/task/src/${"alice@example.com"}/x.ts:1:1)`;
    const thrown = Object.assign(new Error(secret), { stack });
    for (const category of ["crash", "client_crash", "import_failed", "recap_failed"] as const) {
      const { send, adapter } = setup();
      await adapter.report(buildErrorReport({ category, error: thrown }));
      const body = send.mock.calls[0]![1].body;
      expect(body, category).not.toMatch(/alice|example\.com|21\.4|bpm|gpx|trkpt|47\.1/);
      const { event } = envelope(send);
      // Only these fields exist: nothing from the request, the member, or the process.
      expect(Object.keys(event).sort()).toEqual(
        ["environment", "event_id", "exception", "level", "platform", "tags", "timestamp"].sort(),
      );
      expect(event.user).toBeUndefined();
      expect(event.request).toBeUndefined();
      expect(event.server_name).toBeUndefined();
    }
  });

  it("AC-03 returns false, without throwing or retrying, when Sentry answers with an error", async () => {
    const { send, adapter } = setup({ ok: false });
    await expect(adapter.report(REPORT)).resolves.toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("AC-03 returns false, without exposing the cause, when Sentry cannot be reached", async () => {
    const { send, adapter } = setup(new Error("connect ECONNREFUSED dsn abc123publickey"));
    await expect(adapter.report(REPORT)).resolves.toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("waits no longer than the configured time", async () => {
    const { send, adapter } = setup();
    await adapter.report(REPORT);
    expect(envelope(send).init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("Sentry adapter configuration (SC-004)", () => {
  it("builds the real sender from server configuration only", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = createSentryMonitoringAdapter({ SENTRY_DSN: DSN, VERCEL_ENV: "preview" });
    expect(await adapter.report(REPORT)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe(ENDPOINT);
    const event = JSON.parse(init.body.split("\n")[2]!);
    expect(event.environment).toBe("preview");
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/);
    vi.unstubAllGlobals();
  });

  it("uses development when the host sets no environment", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    await createSentryMonitoringAdapter({ SENTRY_DSN: DSN }).report(REPORT);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(init.body.split("\n")[2]!).environment).toBe("development");
    vi.unstubAllGlobals();
  });

  it("reads process.env when no environment is passed", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SENTRY_DSN", DSN);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await createSentryMonitoringAdapter().report(REPORT)).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(init.body.split("\n")[2]!).environment).toBe("production");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    expect(SENTRY_TIMEOUT_MS).toBe(3000);
  });

  it("fails closed without a DSN or with one outside the EU region", () => {
    expect(() => createSentryMonitoringAdapter({})).toThrow(/must be set/);
    expect(() =>
      createSentryMonitoringAdapter({ SENTRY_DSN: "https://k@o1.ingest.sentry.io/1" }),
    ).toThrow(/EU region/);
  });
});
