import { describe, expect, it } from "vitest";
import {
  GOAL_LIMITS,
  GOAL_METRICS,
  buildGoalsView,
  goalProgress,
  isGoalId,
  isGoalMetric,
  isNewMilestone,
  milestoneLevel,
  parseGoalInput,
  reactionFor,
  type GoalItem,
} from "./goals";
import type { TrainingSession } from "./training";

// 2026-12-14 is a Monday, so the week runs 2026-12-14 to 2026-12-20.
const MONDAY = "2026-12-14";
const SUNDAY = "2026-12-20";

function session(date: string, overrides: Partial<TrainingSession> = {}): TrainingSession {
  return {
    date,
    type: "hiking_walking",
    durationMinutes: 60,
    distanceKm: null,
    elevationGainM: null,
    effortForLoad: 5,
    effortEstimated: true,
    ...overrides,
  };
}

function goal(overrides: Partial<GoalItem> = {}): GoalItem {
  return { id: "g1", metric: "hours", target: 4, paused: false, ...overrides };
}

describe("REQ-011 goal input (SC-002, forged metric/type inputs)", () => {
  it("accepts each of the four metrics with a valid target", () => {
    expect(parseGoalInput({ metric: "hours", target: "4.5" })).toEqual({
      ok: true,
      value: { metric: "hours", target: 4.5 },
    });
    expect(parseGoalInput({ metric: "ascent", target: 1500 })).toEqual({
      ok: true,
      value: { metric: "ascent", target: 1500 },
    });
    expect(parseGoalInput({ metric: "distance", target: "20,25" })).toEqual({
      ok: true,
      value: { metric: "distance", target: 20.3 },
    });
    expect(parseGoalInput({ metric: "sessions", target: " 3 " })).toEqual({
      ok: true,
      value: { metric: "sessions", target: 3 },
    });
  });

  it("refuses a metric that is missing or not one of the four", () => {
    expect(parseGoalInput({ target: "3" })).toEqual({ ok: false, errors: { metric: "required" } });
    for (const metric of ["time", "load", "HOURS", "", "hours; drop table", 7, null, ["hours"]]) {
      const result = parseGoalInput({ metric, target: "3" });
      expect(result.ok).toBe(false);
    }
    expect(parseGoalInput({ metric: "time", target: "3" })).toEqual({
      ok: false,
      errors: { metric: "invalid" },
    });
  });

  it("refuses a target that is missing, not a number, zero, negative, or out of range", () => {
    expect(parseGoalInput({ metric: "hours" })).toEqual({
      ok: false,
      errors: { target: "required" },
    });
    for (const target of ["abc", "-3", "1e3", "3 4", "NaN", {}, [], true, Number.NaN]) {
      expect(parseGoalInput({ metric: "sessions", target })).toMatchObject({
        ok: false,
        errors: { target: "invalid" },
      });
    }
    expect(parseGoalInput({ metric: "hours", target: "0" })).toMatchObject({
      errors: { target: "out_of_range" },
    });
    expect(parseGoalInput({ metric: "hours", target: "0.04" })).toMatchObject({
      errors: { target: "out_of_range" },
    });
    for (const metric of GOAL_METRICS) {
      const over = String(GOAL_LIMITS[metric].max + 1);
      expect(parseGoalInput({ metric, target: over })).toMatchObject({
        errors: { target: "out_of_range" },
      });
      expect(parseGoalInput({ metric, target: String(GOAL_LIMITS[metric].max) }).ok).toBe(true);
    }
  });

  it("refuses a fraction for the whole-number metrics", () => {
    expect(parseGoalInput({ metric: "sessions", target: "2.5" })).toMatchObject({
      errors: { target: "invalid" },
    });
    expect(parseGoalInput({ metric: "ascent", target: "800,5" })).toMatchObject({
      errors: { target: "invalid" },
    });
  });

  it("reports a bad metric and a bad target together, and ignores forged extra keys", () => {
    expect(parseGoalInput({ metric: "nope", target: "x" })).toEqual({
      ok: false,
      errors: { metric: "invalid", target: "invalid" },
    });
    const forged = parseGoalInput({
      metric: "hours",
      target: "3",
      userId: "someone-else",
      user_id: "someone-else",
      paused: true,
      milestone_level: 3,
    });
    expect(forged).toEqual({ ok: true, value: { metric: "hours", target: 3 } });
  });

  it("treats a non-object input as empty", () => {
    expect(parseGoalInput(null)).toEqual({
      ok: false,
      errors: { metric: "required", target: "required" },
    });
    expect(parseGoalInput("hours")).toMatchObject({ ok: false });
  });

  it("knows the metrics and goal ids", () => {
    expect(isGoalMetric("ascent")).toBe(true);
    expect(isGoalMetric("steps")).toBe(false);
    expect(isGoalId("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isGoalId("1; drop")).toBe(false);
  });
});

describe("REQ-011 AC-01 progress uses the right metric and the Monday-Sunday period", () => {
  it("AC-01 hours: sums the minutes of the current week only", () => {
    const sessions = [
      session("2026-12-13", { durationMinutes: 600 }), // Sunday before: previous week
      session(MONDAY, { durationMinutes: 90 }),
      session(SUNDAY, { durationMinutes: 30 }),
      session("2026-12-21", { durationMinutes: 600 }), // Monday after: next week
    ];
    const progress = goalProgress(goal({ metric: "hours", target: 4 }), sessions, "2026-12-17");
    expect(progress).toMatchObject({ current: 2, target: 4, percent: 50, level: 1 });
  });

  it("AC-01 the week rolls over at Monday: Sunday evening counts to the old week, Monday starts fresh", () => {
    const sessions = [session("2026-12-20", { durationMinutes: 240 })];
    expect(goalProgress(goal({ target: 4 }), sessions, "2026-12-20")).toMatchObject({
      percent: 100,
      level: 2,
    });
    expect(goalProgress(goal({ target: 4 }), sessions, "2026-12-21")).toMatchObject({
      current: 0,
      percent: 0,
      level: 0,
    });
  });

  it("AC-01 ascent, distance, and sessions each use their own metric", () => {
    const sessions = [
      session(MONDAY, { elevationGainM: 600, distanceKm: 10.4 }),
      session("2026-12-16", { elevationGainM: null, distanceKm: 4.3 }),
      session("2026-12-18", { elevationGainM: 400, distanceKm: null }),
    ];
    const today = "2026-12-18";
    expect(goalProgress(goal({ metric: "ascent", target: 2000 }), sessions, today)).toMatchObject({
      current: 1000,
      percent: 50,
      level: 1,
    });
    expect(goalProgress(goal({ metric: "distance", target: 20 }), sessions, today)).toMatchObject({
      current: 14.7,
      percent: 73,
      level: 1,
    });
    expect(goalProgress(goal({ metric: "sessions", target: 3 }), sessions, today)).toMatchObject({
      current: 3,
      percent: 100,
      level: 2,
    });
  });

  it("AC-01 a week with no sessions shows zero progress and no milestone", () => {
    expect(goalProgress(goal(), [], MONDAY)).toMatchObject({ current: 0, percent: 0, level: 0 });
  });

  it("works across a year boundary", () => {
    // 2026-12-28 is a Monday; the week ends Sunday 2027-01-03.
    const sessions = [session("2027-01-03", { durationMinutes: 120 })];
    expect(goalProgress(goal({ target: 2 }), sessions, "2026-12-30")).toMatchObject({
      percent: 100,
    });
  });
});

describe("REQ-011 AC-02 milestones at 50%, 100%, and exceeded", () => {
  it("AC-02 places each boundary exactly: just under, at, and just over", () => {
    expect(milestoneLevel(0, 100)).toBe(0);
    expect(milestoneLevel(49, 100)).toBe(0);
    expect(milestoneLevel(50, 100)).toBe(1);
    expect(milestoneLevel(99, 100)).toBe(1);
    expect(milestoneLevel(100, 100)).toBe(2);
    expect(milestoneLevel(101, 100)).toBe(3);
    // Odd targets: half is rounded up, never reached early.
    expect(milestoneLevel(2, 5)).toBe(0);
    expect(milestoneLevel(3, 5)).toBe(1);
  });

  it("AC-02 float-prone targets land on the right side of each edge", () => {
    // 1.1 * 60 is 66.00000000000001 in floats, but the goal is exactly 66 minutes.
    const oneAndABit = goal({ target: 1.1 });
    expect(goalProgress(oneAndABit, [session(MONDAY, { durationMinutes: 66 })], MONDAY).level).toBe(
      2,
    );
    expect(goalProgress(oneAndABit, [session(MONDAY, { durationMinutes: 67 })], MONDAY).level).toBe(
      3,
    );
    const smallDistance = goal({ metric: "distance", target: 0.3 });
    const walk = (km: number) => [session(MONDAY, { distanceKm: km })];
    expect(goalProgress(smallDistance, walk(0.3), MONDAY).level).toBe(2);
    expect(goalProgress(smallDistance, walk(0.4), MONDAY).level).toBe(3);
  });

  it("AC-02 percent rounds down, so 100 always means the goal is reached", () => {
    const sessions = [session(MONDAY, { durationMinutes: 239 })];
    expect(goalProgress(goal({ target: 4 }), sessions, MONDAY)).toMatchObject({
      percent: 99,
      level: 1,
    });
  });

  it("AC-02 a session far past the target reports the exceeded milestone and a percent above 100", () => {
    const sessions = [session(MONDAY, { durationMinutes: 480 })];
    expect(goalProgress(goal({ target: 4 }), sessions, MONDAY)).toMatchObject({
      percent: 200,
      level: 3,
    });
  });

  it("AC-02 a milestone is new once per goal and week, and only when higher", () => {
    const week = MONDAY;
    expect(isNewMilestone({ week: null, level: 0 }, week, 1)).toBe(true);
    expect(isNewMilestone({ week, level: 1 }, week, 1)).toBe(false);
    expect(isNewMilestone({ week, level: 1 }, week, 2)).toBe(true);
    expect(isNewMilestone({ week, level: 3 }, week, 2)).toBe(false);
    // A new week starts again from nothing, even if last week reached the top.
    expect(isNewMilestone({ week: "2026-12-07", level: 3 }, week, 1)).toBe(true);
    // Nothing reached, nothing to announce.
    expect(isNewMilestone({ week: null, level: 0 }, week, 0)).toBe(false);
  });

  it("AC-02 maps the three levels to the three reactions", () => {
    expect(reactionFor(1)).toBe("half");
    expect(reactionFor(2)).toBe("reached");
    expect(reactionFor(3)).toBe("exceeded");
  });
});

describe("REQ-011 AC-03 pause, change, and remove", () => {
  const sessions = [session(MONDAY, { durationMinutes: 240 })];

  it("AC-03 a paused goal keeps showing progress but never reaches a milestone", () => {
    expect(goalProgress(goal({ paused: true, target: 4 }), sessions, MONDAY)).toMatchObject({
      paused: true,
      current: 4,
      percent: 100,
      level: 0,
    });
  });

  it("AC-03 a changed target recalculates against the same activity data", () => {
    expect(goalProgress(goal({ target: 8 }), sessions, MONDAY)).toMatchObject({
      percent: 50,
      level: 1,
    });
    expect(goalProgress(goal({ target: 2 }), sessions, MONDAY)).toMatchObject({
      percent: 200,
      level: 3,
    });
  });

  it("AC-03 progress is derived from the activities, which the goal never changes", () => {
    const before = JSON.stringify(sessions);
    buildGoalsView([goal()], sessions, MONDAY);
    expect(JSON.stringify(sessions)).toBe(before);
  });

  it("AC-03 a removed goal is simply absent from the view", () => {
    expect(buildGoalsView([], sessions, MONDAY).goals).toEqual([]);
  });

  it("builds the home read model for the current week in a stable metric order", () => {
    const view = buildGoalsView(
      [
        goal({ id: "s", metric: "sessions", target: 3 }),
        goal({ id: "h", metric: "hours", target: 4 }),
        goal({ id: "a", metric: "ascent", target: 1000 }),
      ],
      sessions,
      "2026-12-17",
    );
    expect(view.weekStart).toBe(MONDAY);
    expect(view.weekEnd).toBe(SUNDAY);
    expect(view.goals.map((g) => g.id)).toEqual(["h", "a", "s"]);
  });
});

describe("REQ-011 AC-04 a missed goal produces no negative state", () => {
  it("AC-04 a week that ends short of the target carries no milestone, flag, or negative field", () => {
    const sessions = [session(SUNDAY, { durationMinutes: 30 })];
    const result = goalProgress(goal({ target: 10 }), sessions, SUNDAY);
    expect(result).toMatchObject({ percent: 5, level: 0 });
    // The read model has no "missed", "failed", or "behind" concept at all.
    expect(Object.keys(result).sort()).toEqual(
      ["current", "id", "level", "metric", "paused", "percent", "target"].sort(),
    );
  });
});
