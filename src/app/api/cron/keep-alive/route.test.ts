import { beforeEach, describe, expect, it, vi } from "vitest";

const handleKeepAliveRequest = vi.hoisted(() => vi.fn());
vi.mock("@/server/jobs/commands", () => ({ handleKeepAliveRequest }));

import * as route from "./route";

beforeEach(() => vi.clearAllMocks());

describe("keep-alive route (SC-014)", () => {
  it("AC-01 hands the Authorization header to the command and relays its status without caching", async () => {
    handleKeepAliveRequest.mockResolvedValue({
      status: 401,
      body: { ok: false, error: "unauthorized" },
    });
    const response = await route.GET(
      new Request("https://app.test/api/cron/keep-alive", {
        headers: { authorization: "Bearer nope" },
      }),
    );
    expect(handleKeepAliveRequest).toHaveBeenCalledWith("Bearer nope");
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("passes null when there is no header, and relays a success body", async () => {
    handleKeepAliveRequest.mockResolvedValue({ status: 200, body: { ok: true } });
    const response = await route.GET(new Request("https://app.test/api/cron/keep-alive"));
    expect(handleKeepAliveRequest).toHaveBeenCalledWith(null);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("exports GET only, so every other method is refused by Next.js", () => {
    const methods = Object.keys(route).filter((name) => /^[A-Z]+$/.test(name));
    expect(methods).toEqual(["GET"]);
  });
});
