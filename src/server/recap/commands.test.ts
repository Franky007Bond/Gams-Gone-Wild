import { beforeEach, describe, expect, it, vi } from "vitest";

const sendWeeklyRecaps = vi.hoisted(() => vi.fn());
const reportRecapFailure = vi.hoisted(() => vi.fn(async () => true));

vi.mock("./service", () => ({ sendWeeklyRecaps, unsubscribeByToken: vi.fn() }));
vi.mock("@/server/monitoring/commands", () => ({ reportRecapFailure }));
vi.mock("@/server/adapters/resend", () => ({
  createResendEmailAdapter: () => ({ kind: "email" }),
}));
vi.mock("@/server/adapters/supabase-recap", () => ({ createRecapStore: () => ({}) }));

import { runWeeklyRecap } from "./commands";

const ENV = { SITE_URL: "https://gams.example/", UNSUBSCRIBE_SECRET: "s".repeat(32) };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("weekly recap run reporting (REQ-020, FR-13.6)", () => {
  it("returns the counts and reports nothing when every email was accepted", async () => {
    sendWeeklyRecaps.mockResolvedValue({ considered: 5, sent: 5, skipped: 0, failed: 0 });
    expect(await runWeeklyRecap(ENV)).toEqual({ considered: 5, sent: 5, skipped: 0, failed: 0 });
    expect(reportRecapFailure).not.toHaveBeenCalled();
  });

  it("AC-01 reports only the counts when some emails were not accepted", async () => {
    sendWeeklyRecaps.mockResolvedValue({ considered: 5, sent: 3, skipped: 0, failed: 2 });
    expect(await runWeeklyRecap(ENV)).toEqual({ considered: 5, sent: 3, skipped: 0, failed: 2 });
    expect(reportRecapFailure).toHaveBeenCalledTimes(1);
    expect(reportRecapFailure).toHaveBeenCalledWith({ counts: { considered: 5, failed: 2 } }, ENV);
  });

  it("reports the error and still throws when the run cannot start", async () => {
    const error = new Error("member list unreadable");
    sendWeeklyRecaps.mockRejectedValue(error);
    await expect(runWeeklyRecap(ENV)).rejects.toBe(error);
    expect(reportRecapFailure).toHaveBeenCalledWith({ error }, ENV);
  });

  it("reports a missing site address as a failed run", async () => {
    await expect(runWeeklyRecap({})).rejects.toThrow(/SITE_URL/);
    expect(reportRecapFailure).toHaveBeenCalledTimes(1);
  });
});
