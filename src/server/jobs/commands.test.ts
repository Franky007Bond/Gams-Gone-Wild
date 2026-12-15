import { beforeEach, describe, expect, it, vi } from "vitest";

const runWeeklyRecap = vi.hoisted(() => vi.fn());
const reportCrash = vi.hoisted(() => vi.fn(async () => true));
const ping = vi.hoisted(() => vi.fn(async () => {}));
const createKeepAliveStore = vi.hoisted(() => vi.fn(() => ({ ping })));

vi.mock("@/server/recap/commands", () => ({ runWeeklyRecap }));
vi.mock("@/server/monitoring/commands", () => ({ reportCrash }));
vi.mock("@/server/adapters/supabase-keepalive", () => ({ createKeepAliveStore }));

import { handleKeepAliveRequest, handleWeeklyRecapRequest } from "./commands";

const SECRET = "c".repeat(40);
const ENV = { CRON_SECRET: SECRET };
const GOOD = `Bearer ${SECRET}`;
const BAD_HEADERS = [null, "", "Bearer", `Bearer ${"d".repeat(40)}`, SECRET, `Basic ${SECRET}`];

beforeEach(() => {
  vi.clearAllMocks();
  ping.mockResolvedValue(undefined);
});

describe("weekly recap trigger (SC-014)", () => {
  it.each(BAD_HEADERS)("AC-01 refuses %s without any side effect", async (header) => {
    const result = await handleWeeklyRecapRequest(header, ENV);
    expect(result).toEqual({ status: 401, body: { ok: false, error: "unauthorized" } });
    expect(runWeeklyRecap).not.toHaveBeenCalled();
    expect(reportCrash).not.toHaveBeenCalled();
  });

  it("AC-01 refuses a correct-looking call when the server has no secret", async () => {
    const result = await handleWeeklyRecapRequest(GOOD, {});
    expect(result.status).toBe(401);
    expect(runWeeklyRecap).not.toHaveBeenCalled();
  });

  it("AC-01 gives the same answer for every refusal", async () => {
    const answers = await Promise.all(
      [...BAD_HEADERS, GOOD].map((h) => handleWeeklyRecapRequest(h, h === GOOD ? {} : ENV)),
    );
    for (const answer of answers) expect(answer).toEqual(answers[0]);
  });

  it("runs the recap for a valid call and returns counts only", async () => {
    runWeeklyRecap.mockResolvedValue({ considered: 4, sent: 3, skipped: 1, failed: 0 });
    const result = await handleWeeklyRecapRequest(GOOD, ENV);
    expect(runWeeklyRecap).toHaveBeenCalledTimes(1);
    expect(runWeeklyRecap).toHaveBeenCalledWith(ENV);
    expect(result).toEqual({
      status: 200,
      body: { ok: true, considered: 4, sent: 3, skipped: 1, failed: 0 },
    });
  });

  it("AC-02 a second call in the same week sends no one again", async () => {
    runWeeklyRecap
      .mockResolvedValueOnce({ considered: 2, sent: 2, skipped: 0, failed: 0 })
      .mockResolvedValueOnce({ considered: 2, sent: 0, skipped: 2, failed: 0 });
    await handleWeeklyRecapRequest(GOOD, ENV);
    const second = await handleWeeklyRecapRequest(GOOD, ENV);
    expect(second.body).toMatchObject({ sent: 0, skipped: 2 });
  });

  it("AC-05 a run that cannot start answers with a fixed failure and no detail", async () => {
    runWeeklyRecap.mockRejectedValue(new Error("secret db text alice@example.com"));
    const result = await handleWeeklyRecapRequest(GOOD, ENV);
    expect(result).toEqual({ status: 500, body: { ok: false, error: "failed" } });
    expect(JSON.stringify(result)).not.toMatch(/secret|alice|@/);
    expect(runWeeklyRecap).toHaveBeenCalledTimes(1);
  });
});

describe("keep-alive trigger (SC-014)", () => {
  it.each(BAD_HEADERS)("AC-01 refuses %s without touching the database", async (header) => {
    const result = await handleKeepAliveRequest(header, ENV);
    expect(result).toEqual({ status: 401, body: { ok: false, error: "unauthorized" } });
    expect(createKeepAliveStore).not.toHaveBeenCalled();
    expect(ping).not.toHaveBeenCalled();
    expect(reportCrash).not.toHaveBeenCalled();
  });

  it("AC-01 refuses when the server has no secret", async () => {
    expect((await handleKeepAliveRequest(GOOD, {})).status).toBe(401);
    expect(ping).not.toHaveBeenCalled();
  });

  it("AC-04 a valid call makes one read-only ping and reports nothing", async () => {
    const result = await handleKeepAliveRequest(GOOD, ENV);
    expect(result).toEqual({ status: 200, body: { ok: true } });
    expect(ping).toHaveBeenCalledTimes(1);
    expect(reportCrash).not.toHaveBeenCalled();
  });

  it("AC-05 reports a failed ping once, redacted, and does not retry", async () => {
    ping.mockRejectedValue(new Error("db down alice@example.com"));
    const result = await handleKeepAliveRequest(GOOD, ENV);
    expect(result).toEqual({ status: 500, body: { ok: false, error: "failed" } });
    expect(ping).toHaveBeenCalledTimes(1);
    expect(reportCrash).toHaveBeenCalledTimes(1);
    expect(reportCrash).toHaveBeenCalledWith(expect.any(Error), ENV);
  });

  it("reports a missing database configuration the same way", async () => {
    const error = new Error("SUPABASE_URL must be set");
    createKeepAliveStore.mockImplementationOnce(() => {
      throw error;
    });
    const result = await handleKeepAliveRequest(GOOD, ENV);
    expect(result).toEqual({ status: 500, body: { ok: false, error: "failed" } });
    expect(reportCrash).toHaveBeenCalledWith(error, ENV);
  });
});
