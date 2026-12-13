import { beforeEach, describe, expect, it, vi } from "vitest";

const finishSignIn = vi.hoisted(() => vi.fn());
vi.mock("@/server/access/commands", () => ({ finishSignIn }));

import { NextRequest } from "next/server";
import { GET } from "./route";

const call = (query: string) => GET(new NextRequest(`https://app.test/auth/callback${query}`));

beforeEach(() => vi.clearAllMocks());

describe("magic-link callback", () => {
  it("AC-03 a valid link signs in and redirects home without the code in the URL (SC-012)", async () => {
    finishSignIn.mockResolvedValue(true);
    const response = await call("?code=secret-one-time-code");
    expect(finishSignIn).toHaveBeenCalledWith("secret-one-time-code");
    expect(response.status).toBe(303);
    const location = response.headers.get("location") ?? "";
    expect(location).toBe("https://app.test/");
    expect(location).not.toContain("secret");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("an expired, replayed, or missing code lands on the re-entry page", async () => {
    finishSignIn.mockResolvedValue(false);
    for (const query of ["?code=used", ""]) {
      const response = await call(query);
      expect(response.headers.get("location")).toBe("https://app.test/sign-in?link=invalid");
    }
  });

  it("ignores any `next` parameter, so it cannot be an open redirect", async () => {
    finishSignIn.mockResolvedValue(true);
    const response = await call("?code=c&next=https://evil.example");
    expect(response.headers.get("location")).toBe("https://app.test/");
  });
});
