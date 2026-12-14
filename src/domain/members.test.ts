import { describe, expect, it } from "vitest";
import { generateInviteCode, isMemberId, isRemovable } from "./members";

describe("generateInviteCode", () => {
  it("returns 12 lower-case hex characters", () => {
    expect(generateInviteCode()).toMatch(/^[0-9a-f]{12}$/);
  });

  it("is built from the random source it is given", () => {
    expect(generateInviteCode(() => new Uint8Array([0, 1, 2, 255, 16, 171]))).toBe("000102ff10ab");
  });

  it("does not repeat", () => {
    expect(new Set(Array.from({ length: 50 }, () => generateInviteCode())).size).toBe(50);
  });
});

describe("isMemberId", () => {
  it("accepts a UUID and rejects everything else", () => {
    expect(isMemberId("11111111-1111-4111-8111-111111111111")).toBe(true);
    for (const bad of ["", "abc", null, undefined, 5, "1; drop table profiles"]) {
      expect(isMemberId(bad)).toBe(false);
    }
  });
});

describe("isRemovable", () => {
  it("allows only another, non-Organizer member", () => {
    expect(isRemovable({ isOrganizer: false, isYou: false })).toBe(true);
    expect(isRemovable({ isOrganizer: true, isYou: false })).toBe(false);
    expect(isRemovable({ isOrganizer: false, isYou: true })).toBe(false);
  });
});
