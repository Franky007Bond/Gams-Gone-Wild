import { describe, expect, it } from "vitest";
import { isPossibleDuplicate, type DuplicateKey } from "./duplicates";

const base: DuplicateKey = { date: "2026-12-13", durationMinutes: 90, distanceKm: 12.3 };

describe("REQ-009 duplicate predicate (AC-03)", () => {
  it("AC-03 flags an activity with the same date, duration, and distance", () => {
    expect(isPossibleDuplicate(base, [{ ...base }])).toBe(true);
  });

  it("AC-03 does not flag when any one of the three values differs", () => {
    expect(isPossibleDuplicate(base, [{ ...base, date: "2026-12-12" }])).toBe(false);
    expect(isPossibleDuplicate(base, [{ ...base, durationMinutes: 91 }])).toBe(false);
    expect(isPossibleDuplicate(base, [{ ...base, distanceKm: 12.4 }])).toBe(false);
    expect(isPossibleDuplicate(base, [{ ...base, distanceKm: null }])).toBe(false);
  });

  it("AC-03 treats two missing distances as the same distance", () => {
    const noDistance = { ...base, distanceKm: null };
    expect(isPossibleDuplicate(noDistance, [{ ...noDistance }])).toBe(true);
  });

  it("AC-03 finds a match anywhere in the list and none in an empty one", () => {
    expect(isPossibleDuplicate(base, [{ ...base, date: "2026-01-01" }, { ...base }])).toBe(true);
    expect(isPossibleDuplicate(base, [])).toBe(false);
  });
});
