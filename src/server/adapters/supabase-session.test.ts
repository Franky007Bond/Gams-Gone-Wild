import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.hoisted(() => vi.fn());
const createServerClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));

import { NextRequest } from "next/server";
import { refreshSession } from "./supabase-session";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  NODE_ENV: "production",
};

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: null }, error: null });
  createServerClient.mockImplementation(() => ({ auth: { getUser } }));
});

describe("session refresh (REQ-003)", () => {
  it("passes the request through untouched when Supabase is not configured", async () => {
    const response = await refreshSession(new NextRequest("https://app.test/"), {});
    expect(response.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it("verifies the session with getUser() and re-applies cookie flags to refreshed cookies", async () => {
    const request = new NextRequest("https://app.test/", { headers: { cookie: "sb=1" } });
    getUser.mockImplementationOnce(async () => {
      createServerClient.mock.calls[0][2].cookies.setAll(
        [{ name: "sb-token", value: "new", options: { httpOnly: false, sameSite: "none" } }],
        { "Cache-Control": "no-store" },
      );
      return { data: { user: { id: "u" } }, error: null };
    });
    const response = await refreshSession(request, env);
    const cookie = response.cookies.get("sb-token");
    expect(cookie?.value).toBe("new");
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    // The refreshed cookie is also written onto the request, so later reads in the same pass see it.
    expect(createServerClient.mock.calls[0][2].cookies.getAll()).toEqual(
      expect.arrayContaining([{ name: "sb", value: "1" }]),
    );
  });

  it("does not fail the request when the provider is down", async () => {
    getUser.mockRejectedValueOnce(new Error("down"));
    const response = await refreshSession(new NextRequest("https://app.test/"), env);
    expect(response.status).toBe(200);
  });
});
