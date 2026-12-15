import { describe, expect, it } from "vitest";
import { isAuthorizedCronRequest, MIN_CRON_SECRET_LENGTH } from "./auth";

const SECRET = "c".repeat(40);

describe("isAuthorizedCronRequest (SC-014, AC-01)", () => {
  it("accepts exactly the bearer secret", () => {
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it.each([
    ["no header", null],
    ["an undefined header", undefined],
    ["an empty header", ""],
    ["only the scheme", "Bearer"],
    ["the scheme and a space", "Bearer "],
    ["no scheme", SECRET],
    ["another scheme", `Basic ${SECRET}`],
    ["a lower-case scheme", `bearer ${SECRET}`],
    ["a wrong secret of the same length", `Bearer ${"d".repeat(40)}`],
    ["a prefix of the secret", `Bearer ${SECRET.slice(0, -1)}`],
    ["the secret with extra characters", `Bearer ${SECRET}x`],
    ["the secret twice", `Bearer ${SECRET} ${SECRET}`],
    ["a leading space", ` Bearer ${SECRET}`],
    ["a trailing space", `Bearer ${SECRET} `],
    ["a tab instead of a space", `Bearer\t${SECRET}`],
    ["a line break", `Bearer ${SECRET}\n`],
    ["an oversized value", `Bearer ${"c".repeat(600)}`],
    ["control characters", `Bearer ${SECRET}\u0000`],
    ["non-ASCII look-alikes", `Bearer ${"с".repeat(40)}`],
  ])("refuses %s", (_label, header) => {
    expect(isAuthorizedCronRequest(header, SECRET)).toBe(false);
  });

  it("refuses everything when the server has no secret, or one that is too short", () => {
    expect(isAuthorizedCronRequest("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}`, undefined)).toBe(false);
    expect(isAuthorizedCronRequest("Bearer ", "")).toBe(false);
    const short = "s".repeat(MIN_CRON_SECRET_LENGTH - 1);
    expect(isAuthorizedCronRequest(`Bearer ${short}`, short)).toBe(false);
    const minimum = "s".repeat(MIN_CRON_SECRET_LENGTH);
    expect(isAuthorizedCronRequest(`Bearer ${minimum}`, minimum)).toBe(true);
  });

  it("does not throw for a header of a different length than the secret", () => {
    expect(() => isAuthorizedCronRequest("Bearer a", SECRET)).not.toThrow();
    expect(() => isAuthorizedCronRequest(`Bearer ${"a".repeat(512)}`, SECRET)).not.toThrow();
  });

  it("refuses a header that is not a string", () => {
    expect(isAuthorizedCronRequest(42 as unknown as string, SECRET)).toBe(false);
    expect(isAuthorizedCronRequest({} as unknown as string, SECRET)).toBe(false);
  });
});
