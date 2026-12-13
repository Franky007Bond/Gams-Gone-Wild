import { describe, expect, it } from "vitest";
import {
  CHALLENGE_HISTORY_LIMIT,
  CHALLENGE_LIMITS,
  CHALLENGE_MAX_PERIOD_DAYS,
  challengeProgress,
  isCalendarDate,
  isChallengeId,
  isChallengeMetric,
  parseChallengeInput,
  recentEnded,
  targetReached,
  type ChallengeItem,
  type GroupPeriodTotals,
} from "./challenges";

const TODAY = "2026-12-14";

const valid = {
  metric: "ascent",
  target: "10000",
  periodStart: "2026-12-14",
  periodEnd: "2027-01-31",
};

function challenge(overrides: Partial<ChallengeItem> = {}): ChallengeItem {
  return {
    id: "c1",
    metric: "ascent",
    target: 1000,
    periodStart: "2026-12-14",
    periodEnd: "2026-12-31",
    status: "active",
    targetReachedAt: null,
    endedAt: null,
    ...overrides,
  };
}

const none: GroupPeriodTotals = { sessions: 0, minutes: 0, ascentM: 0, distanceKm: 0 };

describe("REQ-012 challenge input (AC-04, SC-002)", () => {
  it("AC-04 accepts a valid metric, target, and period", () => {
    expect(parseChallengeInput(valid, TODAY)).toEqual({
      ok: true,
      value: {
        metric: "ascent",
        target: 10000,
        periodStart: "2026-12-14",
        periodEnd: "2027-01-31",
      },
    });
  });

  it("AC-04 accepts each of the four metrics", () => {
    for (const [metric, target] of [
      ["time", "100"],
      ["distance", "250,5"],
      ["sessions", "40"],
    ] as const) {
      expect(parseChallengeInput({ ...valid, metric, target }, TODAY).ok).toBe(true);
    }
    expect(parseChallengeInput({ ...valid, metric: "time", target: 12.34 }, TODAY)).toMatchObject({
      value: { target: 12.3 },
    });
  });

  it("AC-04 rejects missing fields with no state change", () => {
    expect(parseChallengeInput({}, TODAY)).toEqual({
      ok: false,
      errors: {
        metric: "required",
        target: "required",
        periodStart: "required",
        periodEnd: "required",
      },
    });
    expect(parseChallengeInput(null, TODAY).ok).toBe(false);
    expect(parseChallengeInput("x", TODAY).ok).toBe(false);
  });

  it("AC-04 rejects a metric outside the four, a non-numeric target, and fractions for whole metrics", () => {
    expect(parseChallengeInput({ ...valid, metric: "heart_rate" }, TODAY)).toMatchObject({
      errors: { metric: "invalid" },
    });
    expect(parseChallengeInput({ ...valid, target: "lots" }, TODAY)).toMatchObject({
      errors: { target: "invalid" },
    });
    expect(parseChallengeInput({ ...valid, target: {} }, TODAY)).toMatchObject({
      errors: { target: "invalid" },
    });
    expect(parseChallengeInput({ ...valid, target: "10.5" }, TODAY)).toMatchObject({
      errors: { target: "invalid" },
    });
  });

  it("AC-04 rejects a target of zero or above the limit", () => {
    expect(parseChallengeInput({ ...valid, target: "0" }, TODAY)).toMatchObject({
      errors: { target: "out_of_range" },
    });
    const over = String(CHALLENGE_LIMITS.ascent.max + 1);
    expect(parseChallengeInput({ ...valid, target: over }, TODAY)).toMatchObject({
      errors: { target: "out_of_range" },
    });
  });

  it("AC-04 rejects impossible dates and periods that end early or run too long", () => {
    expect(parseChallengeInput({ ...valid, periodStart: "2026-02-30" }, TODAY)).toMatchObject({
      errors: { periodStart: "invalid" },
    });
    expect(parseChallengeInput({ ...valid, periodEnd: "soon" }, TODAY)).toMatchObject({
      errors: { periodEnd: "invalid" },
    });
    expect(parseChallengeInput({ ...valid, periodEnd: "2026-12-13" }, TODAY)).toMatchObject({
      errors: { periodEnd: "out_of_range" },
    });
    expect(parseChallengeInput({ ...valid, periodStart: "2027-02-01" }, TODAY)).toMatchObject({
      errors: { periodEnd: "out_of_range" },
    });
    expect(parseChallengeInput({ ...valid, periodEnd: "2028-12-14" }, TODAY)).toMatchObject({
      errors: { periodEnd: "out_of_range" },
    });
  });

  it("AC-04 allows a one-day period and exactly the longest period", () => {
    expect(parseChallengeInput({ ...valid, periodEnd: "2026-12-14" }, TODAY).ok).toBe(true);
    const lastDay = new Date(
      Date.parse("2026-12-14T00:00:00Z") + (CHALLENGE_MAX_PERIOD_DAYS - 1) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    expect(parseChallengeInput({ ...valid, periodEnd: lastDay }, TODAY).ok).toBe(true);
  });

  it("SC-002 ignores forged status, id, and creator keys", () => {
    const parsed = parseChallengeInput(
      { ...valid, status: "ended", id: "x", createdBy: "y" },
      TODAY,
    );
    expect(parsed).toEqual({
      ok: true,
      value: {
        metric: "ascent",
        target: 10000,
        periodStart: "2026-12-14",
        periodEnd: "2027-01-31",
      },
    });
  });

  it("knows its metrics, ids, and real dates", () => {
    expect(isChallengeMetric("time")).toBe(true);
    expect(isChallengeMetric("hours")).toBe(false);
    expect(isChallengeId("2f1c8f1e-7c3a-4a53-9d0f-0b1c2d3e4f50")).toBe(true);
    expect(isChallengeId("1")).toBe(false);
    expect(isCalendarDate("2027-02-28")).toBe(true);
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2027-2-1")).toBe(false);
    expect(isCalendarDate(20270101)).toBe(false);
  });
});

describe("REQ-012 challenge progress (AC-04)", () => {
  it("AC-04 reads the combined group total for each metric in its display unit", () => {
    const totals: GroupPeriodTotals = {
      sessions: 12,
      minutes: 150,
      ascentM: 800,
      distanceKm: 33.3,
    };
    expect(
      challengeProgress(challenge({ metric: "ascent", target: 1000 }), totals, TODAY),
    ).toMatchObject({ current: 800, percent: 80, reached: false });
    expect(
      challengeProgress(challenge({ metric: "time", target: 5 }), totals, TODAY),
    ).toMatchObject({ current: 2.5, percent: 50 });
    expect(
      challengeProgress(challenge({ metric: "distance", target: 100 }), totals, TODAY),
    ).toMatchObject({ current: 33.3, percent: 33 });
    expect(
      challengeProgress(challenge({ metric: "sessions", target: 24 }), totals, TODAY),
    ).toMatchObject({ current: 12, percent: 50 });
  });

  it("AC-04 is reached exactly at the target, with percent 100 and never earlier", () => {
    expect(targetReached(challenge({ target: 1000 }), { ...none, ascentM: 999 })).toBe(false);
    expect(targetReached(challenge({ target: 1000 }), { ...none, ascentM: 1000 })).toBe(true);
    expect(
      targetReached(challenge({ metric: "time", target: 1.5 }), { ...none, minutes: 89 }),
    ).toBe(false);
    expect(
      targetReached(challenge({ metric: "time", target: 1.5 }), { ...none, minutes: 90 }),
    ).toBe(true);
    expect(
      targetReached(challenge({ metric: "distance", target: 10 }), { ...none, distanceKm: 9.9 }),
    ).toBe(false);
    expect(
      targetReached(challenge({ metric: "distance", target: 10 }), { ...none, distanceKm: 10 }),
    ).toBe(true);
    expect(
      challengeProgress(challenge({ target: 1000 }), { ...none, ascentM: 1000 }, TODAY),
    ).toMatchObject({ percent: 100, reached: true });
    expect(
      challengeProgress(challenge({ target: 1000 }), { ...none, ascentM: 1500 }, TODAY).percent,
    ).toBe(150);
  });

  it("FR-5.3 a reached challenge stays reached when the total later falls", () => {
    const reached = challenge({ targetReachedAt: "2026-12-20T10:00:00Z" });
    expect(challengeProgress(reached, { ...none, ascentM: 10 }, TODAY).reached).toBe(true);
  });

  it("shows whether the period has passed, without ending the challenge", () => {
    expect(challengeProgress(challenge({ periodEnd: "2026-12-14" }), none, TODAY).periodOver).toBe(
      false,
    );
    expect(challengeProgress(challenge({ periodEnd: "2026-12-13" }), none, TODAY)).toMatchObject({
      periodOver: true,
      status: "active",
    });
  });

  it("contains no member identity", () => {
    const view = challengeProgress(challenge(), { ...none, ascentM: 5 }, TODAY);
    expect(Object.keys(view).sort()).toEqual([
      "current",
      "id",
      "metric",
      "percent",
      "periodEnd",
      "periodOver",
      "periodStart",
      "reached",
      "status",
      "target",
    ]);
  });
});

describe("REQ-012 challenge history (AC-04)", () => {
  it("AC-04 keeps ended challenges newest first, at most the history limit", () => {
    const ended = Array.from({ length: CHALLENGE_HISTORY_LIMIT + 2 }, (_, i) => ({
      id: `c${i}`,
      endedAt: `2026-12-0${i + 1}T00:00:00Z`,
    }));
    const recent = recentEnded([...ended, { id: "active", endedAt: null }]);
    expect(recent).toHaveLength(CHALLENGE_HISTORY_LIMIT);
    expect(recent[0]!.id).toBe("c6");
    expect(recent.map((c) => c.id)).not.toContain("active");
  });
});
