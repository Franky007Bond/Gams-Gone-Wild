import { describe, expect, it } from "vitest";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "./token";

const SECRET = "s".repeat(40);
const OTHER = "o".repeat(40);
const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

describe("unsubscribe token (FR-9.4, SC-004)", () => {
  it("round-trips the member the link was made for", () => {
    expect(verifyUnsubscribeToken(signUnsubscribeToken(ALICE, SECRET), SECRET)).toBe(ALICE);
  });

  it("carries only the member id and a signature, no address or name", () => {
    expect(signUnsubscribeToken(ALICE, SECRET)).toMatch(/^[0-9a-f-]{36}\.[A-Za-z0-9_-]+$/);
  });

  it("refuses a token signed with another secret", () => {
    expect(verifyUnsubscribeToken(signUnsubscribeToken(ALICE, OTHER), SECRET)).toBeNull();
  });

  it("refuses another member's id on a valid signature", () => {
    const signature = signUnsubscribeToken(ALICE, SECRET).split(".")[1];
    expect(verifyUnsubscribeToken(`${BOB}.${signature}`, SECRET)).toBeNull();
  });

  it.each([
    undefined,
    null,
    42,
    "",
    "nope",
    `${ALICE}`,
    `${ALICE}.`,
    `${ALICE}.abc.def`,
    "not-a-uuid.abc",
    `${ALICE}.${"x".repeat(300)}`,
  ])("refuses a malformed token: %s", (token) => {
    expect(verifyUnsubscribeToken(token, SECRET)).toBeNull();
  });

  it("refuses a tampered signature", () => {
    const token = signUnsubscribeToken(ALICE, SECRET);
    const last = token.endsWith("A") ? "B" : "A";
    expect(verifyUnsubscribeToken(token.slice(0, -1) + last, SECRET)).toBeNull();
  });

  it("fails closed without a long enough secret", () => {
    expect(() => signUnsubscribeToken(ALICE, undefined)).toThrow(/UNSUBSCRIBE_SECRET/);
    expect(() => signUnsubscribeToken(ALICE, "short")).toThrow(/UNSUBSCRIBE_SECRET/);
    expect(() => verifyUnsubscribeToken(`${ALICE}.abc`, undefined)).toThrow(/UNSUBSCRIBE_SECRET/);
  });

  it("refuses to sign something that is not a member id", () => {
    expect(() => signUnsubscribeToken("alice", SECRET)).toThrow(/member id/);
  });
});
