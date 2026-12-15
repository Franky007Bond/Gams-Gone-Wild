import { describe, expect, it } from "vitest";
import { isActivityId as isFeedActivityId } from "./feed";
import { isActivityId } from "./activity";
import { isUuid } from "./ids";
import { isMotivationItemId } from "./motivation";
import { isResourceId } from "./resources";

const VALID = "3f2b8c1e-9d4a-4e6b-8a1f-0c5d7e9b2a41";

describe("REQ-024 SC-002 id check", () => {
  it("AC-02 accepts a canonical UUID in either case", () => {
    expect(isUuid(VALID)).toBe(true);
    expect(isUuid(VALID.toUpperCase())).toBe(true);
  });

  it("AC-02 refuses anything that is not a canonical UUID string", () => {
    const bad: unknown[] = [
      undefined,
      null,
      42,
      {},
      [VALID],
      "",
      " ",
      "not-an-id",
      `${VALID} `,
      ` ${VALID}`,
      `${VALID}\n`,
      VALID.slice(1),
      `${VALID}0`,
      VALID.replaceAll("-", ""),
      VALID.replace("3f2b8c1e", "3f2b8c1g"),
      `${VALID}' OR '1'='1`,
      "../../etc/passwd",
    ];
    for (const value of bad) expect(isUuid(value), String(value)).toBe(false);
  });

  it("AC-02 every feature id check is the same check", () => {
    for (const check of [isActivityId, isFeedActivityId, isMotivationItemId, isResourceId]) {
      expect(check(VALID)).toBe(true);
      expect(check("1; drop table activities")).toBe(false);
      expect(check(undefined)).toBe(false);
    }
  });
});
