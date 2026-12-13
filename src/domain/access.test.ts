import { describe, expect, it } from "vitest";
import {
  AUTH_CODE_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  INVITE_CODE_MAX_LENGTH,
  inviteCodeMatches,
  parseAuthCode,
  parseEmail,
  parseInviteCode,
} from "./access";

describe("access input validation (SC-002)", () => {
  it("normalizes a plausible email", () => {
    expect(parseEmail("  Frank@Example.COM ")).toBe("frank@example.com");
  });

  it.each([
    undefined,
    null,
    42,
    {},
    ["a@b.co"],
    "",
    "   ",
    "no-at-sign",
    "two@@example.com",
    "spa ce@example.com",
    "a@b",
    "a@b.co\nBcc: x@y.z",
    `${"a".repeat(EMAIL_MAX_LENGTH)}@example.com`,
  ])("rejects %j as an email", (value) => {
    expect(parseEmail(value)).toBeNull();
  });

  it("trims an invite code and rejects empty, oversized, non-text, or control-character codes", () => {
    expect(parseInviteCode("  abc123 ")).toBe("abc123");
    for (const value of [
      undefined,
      7,
      "",
      "   ",
      "a\u0000b",
      "x".repeat(INVITE_CODE_MAX_LENGTH + 1),
    ]) {
      expect(parseInviteCode(value)).toBeNull();
    }
  });

  it("accepts a callback code unchanged and rejects unusable ones", () => {
    expect(parseAuthCode("abc-123")).toBe("abc-123");
    for (const value of [null, 5, "", "bad\ncode", "x".repeat(AUTH_CODE_MAX_LENGTH + 1)]) {
      expect(parseAuthCode(value)).toBeNull();
    }
  });

  it("matches an invite code exactly and treats a replaced code as no match (FR-1.4, FR-1.6)", () => {
    expect(inviteCodeMatches("abc123", "abc123")).toBe(true);
    expect(inviteCodeMatches("ABC123", "abc123")).toBe(false);
    expect(inviteCodeMatches("old-code", "new-code")).toBe(false);
    expect(inviteCodeMatches("", "abc123")).toBe(false);
  });
});
