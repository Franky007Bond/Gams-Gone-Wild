import { beforeEach, describe, expect, it, vi } from "vitest";

const handleWeeklyRecapRequest = vi.hoisted(() => vi.fn());
vi.mock("@/server/jobs/commands", () => ({ handleWeeklyRecapRequest }));

import * as route from "./route";

beforeEach(() => vi.clearAllMocks());

describe("weekly recap route (SC-014)", () => {
  it("AC-01 hands the Authorization header to the command and relays its status without caching", async () => {
    handleWeeklyRecapRequest.mockResolvedValue({
      status: 401,
      body: { ok: false, error: "unauthorized" },
    });
    const response = await route.GET(
      new Request("https://app.test/api/cron/weekly-recap", {
        headers: { authorization: "Bearer nope" },
      }),
    );
    expect(handleWeeklyRecapRequest).toHaveBeenCalledWith("Bearer nope");
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: false, error: "unauthorized" });
  });

  it("passes null when there is no header, and relays a success body", async () => {
    handleWeeklyRecapRequest.mockResolvedValue({ status: 200, body: { ok: true, sent: 2 } });
    const response = await route.GET(new Request("https://app.test/api/cron/weekly-recap"));
    expect(handleWeeklyRecapRequest).toHaveBeenCalledWith(null);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, sent: 2 });
  });

  it("exports GET only, so every other method is refused by Next.js", () => {
    const methods = Object.keys(route).filter((name) => /^[A-Z]+$/.test(name));
    expect(methods).toEqual(["GET"]);
  });
});
