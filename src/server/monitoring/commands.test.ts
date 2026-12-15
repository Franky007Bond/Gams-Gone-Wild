import { afterEach, describe, expect, it, vi } from "vitest";

const DSN = "https://abc123publickey@o4501.ingest.de.sentry.io/987654";

import {
  reportBrowserCrash,
  reportCrash,
  reportImportFailure,
  reportRecapFailure,
  resetMonitorForTests,
} from "./commands";

function sentBodies(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map((call) => (call[1] as { body: string }).body);
}

afterEach(() => {
  resetMonitorForTests();
  vi.unstubAllGlobals();
});

describe("error reporting commands (REQ-020)", () => {
  it("AC-02 sends crash, browser crash, import, and recap reports to the configured project only", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const env = { SENTRY_DSN: DSN };
    expect(await reportCrash(new Error("alice@example.com"), env)).toBe(true);
    expect(await reportBrowserCrash(env)).toBe(true);
    expect(await reportImportFailure(env)).toBe(true);
    expect(await reportRecapFailure({ counts: { considered: 10, failed: 3 } }, env)).toBe(true);
    const urls = fetchMock.mock.calls.map((call) => (call as unknown[])[0]);
    expect(new Set(urls)).toEqual(
      new Set(["https://o4501.ingest.de.sentry.io/api/987654/envelope/"]),
    );
    const categories = sentBodies(fetchMock).map(
      (body) => JSON.parse(body.split("\n")[2]!).tags.category,
    );
    expect(categories).toEqual(["crash", "client_crash", "import_failed", "recap_failed"]);
    expect(sentBodies(fetchMock).join("\n")).not.toMatch(/alice|example\.com/);
  });

  it("reports a whole recap failure with its error and no counts", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await reportRecapFailure({ error: new RangeError("x") }, { SENTRY_DSN: DSN })).toBe(
      true,
    );
    const event = JSON.parse(sentBodies(fetchMock)[0]!.split("\n")[2]!);
    expect(event.exception.values[0].type).toBe("RangeError");
    expect(event.extra).toBeUndefined();
  });

  it("AC-03 keeps the one monitor, so the browser throttle holds across calls", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const env = { SENTRY_DSN: DSN };
    expect(await reportImportFailure(env)).toBe(true);
    expect(await reportImportFailure(env)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("AC-03 reports false, and sends nothing, when no DSN is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await reportCrash(new Error("x"), {})).toBe(false);
    expect(await reportBrowserCrash({})).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("AC-03 sends nothing outside the EU region and does not throw", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const env = { SENTRY_DSN: "https://k@o1.ingest.us.sentry.io/1" };
    expect(await reportCrash(new Error("x"), env)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("AC-03 reports false, and does not throw, when Sentry is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      }),
    );
    expect(await reportCrash(new Error("x"), { SENTRY_DSN: DSN })).toBe(false);
  });

  it("reads process.env when no environment is passed", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SENTRY_DSN", DSN);
    expect(await reportCrash(new Error("x"))).toBe(true);
    expect(await reportBrowserCrash()).toBe(true);
    expect(await reportImportFailure()).toBe(true);
    expect(await reportRecapFailure({})).toBe(true);
    vi.unstubAllEnvs();
  });
});
