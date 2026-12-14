import { describe, expect, it } from "vitest";
import {
  INACTIVE_DAYS,
  INACTIVE_DISCLOSURE_MIN,
  bucketInactive,
  healthWindow,
  toGroupHealthView,
  type HealthFigures,
} from "./health";

const FIGURES: HealthFigures = {
  members: 9,
  activeThisWeek: 6,
  sessionsThisWeek: 11,
  minutesThisWeek: 90,
  sessionsTotal: 140,
  minutesTotal: 125,
  inactive: 4,
};

describe("REQ-016 group health rules", () => {
  it("FR-13.7 the thresholds are the ones the specification names", () => {
    expect(INACTIVE_DAYS).toBe(14);
    expect(INACTIVE_DISCLOSURE_MIN).toBe(3);
  });

  it.each([0, 1, 2])("AC-04 SC-019 an inactive count of %i is shown as 'fewer than 3'", (count) => {
    expect(bucketInactive(count)).toEqual({ kind: "fewer_than_3" });
  });

  it.each([3, 4, 12])("AC-04 SC-019 an inactive count of %i is shown as the number", (count) => {
    expect(bucketInactive(count)).toEqual({ kind: "count", count });
  });

  it("AC-04 SC-019 the view never carries the exact count below 3", () => {
    for (const inactive of [0, 1, 2]) {
      const view = toGroupHealthView({ ...FIGURES, inactive }, { pending: 0, flagged: 0 });
      expect(view.inactive).toEqual({ kind: "fewer_than_3" });
      expect(Object.keys(view)).not.toContain("inactiveCount");
      expect(Object.keys(view.inactive)).toEqual(["kind"]);
    }
  });

  it("AC-04 FR-13.3 the view holds the whole-group figures, hours to one decimal, and the queue", () => {
    expect(toGroupHealthView(FIGURES, { pending: 3, flagged: 2 })).toEqual({
      members: 9,
      activeThisWeek: 6,
      sessionsThisWeek: 11,
      hoursThisWeek: 1.5,
      sessionsTotal: 140,
      hoursTotal: 2.1,
      inactive: { kind: "count", count: 4 },
      pendingContent: 3,
      flaggedContent: 2,
    });
  });

  it("AC-04 the view has no field that could carry a member name or id", () => {
    const view = toGroupHealthView(FIGURES, { pending: 0, flagged: 0 });
    expect(Object.keys(view).filter((key) => /name|user|member(?!s$)|id$/i.test(key))).toEqual([]);
  });

  it("FR-13.3 the week runs Monday to Sunday and the inactivity cut-off is 14 days", () => {
    // Wednesday 16 December 2026.
    expect(healthWindow("2026-12-16")).toEqual({
      weekStart: "2026-12-14",
      weekEnd: "2026-12-20",
      inactiveSince: "2026-12-03",
    });
    // A Monday and a Sunday belong to the same week as the days between.
    expect(healthWindow("2026-12-14").weekStart).toBe("2026-12-14");
    expect(healthWindow("2026-12-20")).toMatchObject({
      weekStart: "2026-12-14",
      weekEnd: "2026-12-20",
    });
  });

  it("FR-13.3 a last session exactly 14 days ago is inactive and 13 days ago is not", () => {
    const { inactiveSince } = healthWindow("2026-12-16");
    // "No session on or after inactiveSince": 14 days ago (12-02) is before it, 13 days ago is not.
    expect("2026-12-02" < inactiveSince).toBe(true);
    expect("2026-12-03" < inactiveSince).toBe(false);
  });
});
