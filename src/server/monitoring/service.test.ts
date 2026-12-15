import { describe, expect, it, vi } from "vitest";
import type { ErrorReport } from "@/domain/error-report";
import { BROWSER_REPORT_GAP_MS, createMonitor } from "./service";

function setup(result: boolean | Error = true) {
  let clock = 1_000_000;
  const report = vi.fn<(report: ErrorReport) => Promise<boolean>>(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  const monitor = createMonitor({ adapter: { report }, now: () => clock });
  return {
    report,
    monitor,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("error reporting service (SC-007)", () => {
  it("AC-01 passes only the redacted report to the provider", async () => {
    const { report, monitor } = setup();
    const error = Object.assign(new Error("alice@example.com ran 21.4 km"), {
      stack: "Error: alice@example.com\n    at save (/var/task/x.ts:1:1)",
    });
    expect(await monitor.report({ category: "crash", error })).toBe(true);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).toEqual({
      category: "crash",
      errorType: "Error",
      frames: [{ function: "save", file: "x.ts", line: 1 }],
    });
    expect(JSON.stringify(report.mock.calls)).not.toMatch(/alice|21\.4/);
  });

  it("AC-03 returns false when the provider declines, without retrying", async () => {
    const { report, monitor } = setup(false);
    expect(await monitor.report({ category: "crash" })).toBe(false);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("AC-03 returns false, and does not throw, when the provider fails", async () => {
    const { report, monitor } = setup(new Error("sentry down: dsn secret"));
    await expect(monitor.report({ category: "recap_failed" })).resolves.toBe(false);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("does not throw when the input itself is unusable", async () => {
    const { monitor } = setup();
    const hostile = {
      get category(): never {
        throw new Error("boom");
      },
    };
    await expect(monitor.report(hostile as never)).resolves.toBe(false);
  });

  it("sends a report only a browser can trigger once a minute per kind", async () => {
    const { report, monitor, advance } = setup();
    expect(await monitor.report({ category: "client_crash" })).toBe(true);
    expect(await monitor.report({ category: "client_crash" })).toBe(false);
    // A different kind has its own window.
    expect(await monitor.report({ category: "import_failed" })).toBe(true);
    expect(await monitor.report({ category: "import_failed" })).toBe(false);
    expect(report).toHaveBeenCalledTimes(2);
    advance(BROWSER_REPORT_GAP_MS - 1);
    expect(await monitor.report({ category: "client_crash" })).toBe(false);
    advance(1);
    expect(await monitor.report({ category: "client_crash" })).toBe(true);
    expect(report).toHaveBeenCalledTimes(3);
  });

  it("does not throttle crashes and recap failures that only the server starts", async () => {
    const { report, monitor } = setup();
    for (let i = 0; i < 3; i += 1) {
      expect(await monitor.report({ category: "crash" })).toBe(true);
      expect(await monitor.report({ category: "recap_failed" })).toBe(true);
    }
    expect(report).toHaveBeenCalledTimes(6);
  });
});
