import { describe, expect, it } from "vitest";
import {
  GROUP_AVERAGE_MIN_MEMBERS,
  activityShares,
  addDays,
  buildAnalysis,
  buildComparison,
  classifyLoad,
  classifyTrend,
  comparisonWeeks,
  parseRange,
  rangeBounds,
  sessionLoad,
  summarizeLoad,
  weekLoad,
  weekStart,
  type GroupWeekAverage,
  type TrainingSession,
} from "./training";

// Wednesday. The current week is Monday 2026-12-14 to Sunday 2026-12-20.
const TODAY = "2026-12-16";
const CURRENT = "2026-12-14";

function session(date: string, minutes: number, extra: Partial<TrainingSession> = {}) {
  return {
    date,
    type: "hiking_walking",
    durationMinutes: minutes,
    distanceKm: null,
    elevationGainM: null,
    effortForLoad: 5,
    effortEstimated: false,
    ...extra,
  } satisfies TrainingSession;
}

/** A session worth exactly `load` (60 minutes at effort load/60 would not be whole; use effort 1). */
function loadSession(date: string, load: number, extra: Partial<TrainingSession> = {}) {
  return session(date, load, { effortForLoad: 1, ...extra });
}

describe("date helpers", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(weekStart("2026-12-16")).toBe("2026-12-14");
    expect(weekStart("2026-12-20")).toBe("2026-12-14");
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("parses the range from an untrusted value", () => {
    expect(parseRange("7d")).toBe("7d");
    expect(parseRange("4w")).toBe("4w");
    expect(parseRange("all")).toBe("all");
    expect(parseRange(["all", "7d"])).toBe("all");
    expect(parseRange("1y")).toBe("7d");
    expect(parseRange(undefined)).toBe("7d");
    expect(parseRange({ toString: () => "all" })).toBe("7d");
  });
});

describe("AC-02 training load and thresholds", () => {
  it("a session's load is minutes times effort, 5 when effort is missing", () => {
    expect(sessionLoad({ durationMinutes: 60, effortForLoad: 7 })).toBe(420);
    expect(sessionLoad({ durationMinutes: 40, effortForLoad: 5 })).toBe(200);
  });

  it("a week's load is the sum of its Monday-to-Sunday sessions", () => {
    const sessions = [
      session("2026-12-13", 100), // Sunday before: other week
      session("2026-12-14", 60, { effortForLoad: 2 }), // 120
      session("2026-12-20", 30, { effortForLoad: 4 }), // 120, Sunday still in the week
      session("2026-12-21", 100), // Monday after: other week
    ];
    expect(weekLoad(sessions, CURRENT)).toBe(240);
  });

  it("classifies light below 75%, steady from 75% to 125%, strong above 125%", () => {
    expect(classifyLoad(74, 100)).toBe("light");
    expect(classifyLoad(75, 100)).toBe("steady");
    expect(classifyLoad(100, 100)).toBe("steady");
    expect(classifyLoad(125, 100)).toBe("steady");
    expect(classifyLoad(126, 100)).toBe("strong");
    expect(classifyLoad(0, 100)).toBe("light");
  });

  it("compares with the average of the previous four weeks", () => {
    const sessions = [
      loadSession("2026-11-17", 100),
      loadSession("2026-11-24", 200),
      loadSession("2026-12-01", 300),
      loadSession("2026-12-08", 400),
      loadSession("2026-12-15", 250), // current week; average of the four is 250
    ];
    const load = summarizeLoad(sessions, TODAY);
    expect(load.weeksUsed).toBe(4);
    expect(load.baselineLoad).toBe(250);
    expect(load.currentLoad).toBe(250);
    expect(load.percentOfBaseline).toBe(100);
    expect(load.label).toBe("steady");
    expect(load.trend).toBe("none");
  });

  it("uses only the four most recent previous weeks", () => {
    const sessions = [
      loadSession("2026-10-05", 5000), // far older than four weeks: ignored
      loadSession("2026-11-17", 100),
      loadSession("2026-11-24", 100),
      loadSession("2026-12-01", 100),
      loadSession("2026-12-08", 100),
      loadSession("2026-12-15", 100),
    ];
    const load = summarizeLoad(sessions, TODAY);
    expect(load.weeksUsed).toBe(4);
    expect(load.baselineLoad).toBe(100);
  });

  it("with fewer than four previous weeks it uses the weeks available", () => {
    const one = summarizeLoad(
      [loadSession("2026-12-08", 200), loadSession("2026-12-15", 100)],
      TODAY,
    );
    expect(one.weeksUsed).toBe(1);
    expect(one.baselineLoad).toBe(200);
    expect(one.label).toBe("light");

    const two = summarizeLoad(
      [loadSession("2026-12-01", 100), loadSession("2026-12-15", 300)],
      TODAY,
    );
    // Weeks 12-01 and 12-08 are available; the empty 12-08 week counts as zero.
    expect(two.weeksUsed).toBe(2);
    expect(two.baselineLoad).toBe(50);
    expect(two.label).toBe("strong");
  });

  it("with no previous week there is no label and no trend (first-week state)", () => {
    const none = summarizeLoad([], TODAY);
    expect(none).toMatchObject({
      weeksUsed: 0,
      baselineLoad: null,
      percentOfBaseline: null,
      label: null,
      trend: "none",
      currentLoad: 0,
    });
    const firstWeek = summarizeLoad([loadSession("2026-12-15", 500)], TODAY);
    expect(firstWeek.weeksUsed).toBe(0);
    expect(firstWeek.label).toBeNull();
    expect(firstWeek.currentLoad).toBe(500);
  });

  it("a session dated after the current week does not create previous weeks", () => {
    const load = summarizeLoad([loadSession("2026-12-21", 100)], TODAY);
    expect(load.weeksUsed).toBe(0);
    expect(load.label).toBeNull();
  });

  it("an all-empty baseline cannot be compared against and gives no label", () => {
    // Last session is more than four weeks back, so all four baseline weeks are empty.
    const load = summarizeLoad(
      [loadSession("2026-09-01", 100), loadSession("2026-12-15", 100)],
      TODAY,
    );
    expect(load.weeksUsed).toBe(4);
    expect(load.baselineLoad).toBeNull();
    expect(load.label).toBeNull();
    expect(load.trend).toBe("none");
  });

  it("marks load as estimated when a session in the current or baseline weeks lacks effort", () => {
    const base = [loadSession("2026-12-08", 100), loadSession("2026-12-15", 100)];
    expect(summarizeLoad(base, TODAY).estimated).toBe(false);
    expect(
      summarizeLoad([...base, loadSession("2026-12-16", 10, { effortEstimated: true })], TODAY)
        .estimated,
    ).toBe(true);
    expect(
      summarizeLoad([loadSession("2026-12-09", 10, { effortEstimated: true }), ...base], TODAY)
        .estimated,
    ).toBe(true);
    // An estimated session older than the baseline window does not count.
    expect(
      summarizeLoad([loadSession("2026-09-01", 10, { effortEstimated: true }), ...base], TODAY)
        .estimated,
    ).toBe(false);
  });
});

describe("AC-03 trend hints", () => {
  it("shows no hint up to a 30% rise", () => {
    expect(classifyTrend(130, 100)).toBe("none");
    expect(classifyTrend(100, 100)).toBe("none");
  });

  it("shows the gentle hint above a 30% rise, up to 50%", () => {
    expect(classifyTrend(131, 100)).toBe("gentle");
    expect(classifyTrend(150, 100)).toBe("gentle");
  });

  it("shows the strong hint above a 50% rise", () => {
    expect(classifyTrend(151, 100)).toBe("strong");
    expect(classifyTrend(400, 100)).toBe("strong");
  });

  it("is derived for the current week against the baseline", () => {
    const rising = summarizeLoad(
      [loadSession("2026-12-08", 100), loadSession("2026-12-15", 140)],
      TODAY,
    );
    expect(rising.trend).toBe("gentle");
    const jump = summarizeLoad(
      [loadSession("2026-12-08", 100), loadSession("2026-12-15", 160)],
      TODAY,
    );
    expect(jump.trend).toBe("strong");
  });
});

describe("AC-04 declines and empty states", () => {
  it("a decline is light, never a trend hint", () => {
    const load = summarizeLoad(
      [loadSession("2026-12-08", 400), loadSession("2026-12-15", 100)],
      TODAY,
    );
    expect(load.label).toBe("light");
    expect(load.trend).toBe("none");
  });

  it("a range with no data is an empty state, not empty charts", () => {
    const view = buildAnalysis({ sessions: [], range: "4w", today: TODAY, groupAverages: null });
    expect(view.empty).toBe("no_activities");
    expect(view.comment).toBe("first_week");
    expect(view.totals).toEqual({ sessions: 0, minutes: 0, distanceKm: 0, ascentM: 0 });
    expect(view.shares).toEqual([]);
  });

  it("data outside the range gives the quiet-stretch empty state", () => {
    const view = buildAnalysis({
      sessions: [session("2026-10-01", 60)],
      range: "7d",
      today: TODAY,
      groupAverages: null,
    });
    expect(view.empty).toBe("none_in_range");
  });

  it("with data in the range the empty state is off and the comment follows the load label", () => {
    const view = buildAnalysis({
      sessions: [loadSession("2026-12-08", 100), loadSession("2026-12-15", 100)],
      range: "7d",
      today: TODAY,
      groupAverages: null,
    });
    expect(view.empty).toBeNull();
    expect(view.comment).toBe("steady");
  });

  it("the first week gets the first-week comment", () => {
    const view = buildAnalysis({
      sessions: [session("2026-12-15", 60)],
      range: "7d",
      today: TODAY,
      groupAverages: null,
    });
    expect(view.load.label).toBeNull();
    expect(view.comment).toBe("first_week");
  });
});

describe("AC-01 ranges, totals, bars, and shares", () => {
  const sessions = [
    session("2026-12-08", 30, { distanceKm: 3, elevationGainM: 100, type: "running" }), // previous week
    session("2026-12-10", 60, { distanceKm: 5.5, elevationGainM: 300 }),
    session("2026-12-15", 90, { distanceKm: 10.25, elevationGainM: 700 }),
    session("2026-12-16", 30, { type: "running" }), // no distance or ascent
    session("2026-11-02", 45), // older than four weeks
  ];

  it("bounds the ranges: 7 days, 4 calendar weeks, and since the first session", () => {
    expect(rangeBounds("7d", sessions, TODAY)).toEqual({ from: "2026-12-10", to: TODAY });
    expect(rangeBounds("4w", sessions, TODAY)).toEqual({ from: "2026-11-23", to: "2026-12-20" });
    expect(rangeBounds("all", sessions, TODAY)).toEqual({ from: "2026-11-02", to: "2026-12-20" });
    expect(rangeBounds("all", [], TODAY)).toEqual({ from: TODAY, to: "2026-12-20" });
    expect(rangeBounds("all", [session("2027-01-05", 10)], TODAY).from).toBe(TODAY);
  });

  it("the 7-day range counts the last seven days with daily bars", () => {
    const view = buildAnalysis({ sessions, range: "7d", today: TODAY, groupAverages: null });
    expect(view.totals).toEqual({ sessions: 3, minutes: 180, distanceKm: 15.8, ascentM: 1000 });
    expect(view.bars.kind).toBe("daily");
    expect(view.bars.buckets).toHaveLength(7);
    expect(view.bars.buckets.map((b) => b.start)[0]).toBe("2026-12-10");
    expect(view.bars.buckets.find((b) => b.start === "2026-12-15")).toMatchObject({
      minutes: 90,
      distanceKm: 10.3,
      ascentM: 700,
    });
    expect(view.bars.buckets.find((b) => b.start === "2026-12-11")).toMatchObject({
      minutes: 0,
      distanceKm: 0,
      ascentM: 0,
    });
  });

  it("the 4-week range uses weekly bars over four calendar weeks", () => {
    const view = buildAnalysis({ sessions, range: "4w", today: TODAY, groupAverages: null });
    expect(view.bars.kind).toBe("weekly");
    expect(view.bars.buckets.map((b) => b.start)).toEqual([
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    expect(view.bars.buckets.map((b) => b.minutes)).toEqual([0, 0, 90, 120]);
    expect(view.totals.sessions).toBe(4);
    expect(view.totals.minutes).toBe(210);
  });

  it("the since-the-start range covers every week from the first session", () => {
    const view = buildAnalysis({ sessions, range: "all", today: TODAY, groupAverages: null });
    expect(view.bars.buckets[0]?.start).toBe("2026-11-02");
    expect(view.bars.buckets).toHaveLength(7);
    expect(view.totals.sessions).toBe(5);
    expect(view.totals.minutes).toBe(255);
  });

  it("shares of training time per activity type add up from the range's sessions", () => {
    const view = buildAnalysis({ sessions, range: "7d", today: TODAY, groupAverages: null });
    expect(view.shares).toEqual([
      { type: "hiking_walking", minutes: 150, percent: 83 },
      { type: "running", minutes: 30, percent: 17 },
    ]);
  });

  it("orders equal shares by type and handles zero-minute data", () => {
    expect(
      activityShares([
        session("2026-12-15", 30, { type: "running" }),
        session("2026-12-15", 30, { type: "cycling" }),
      ]).map((s) => s.type),
    ).toEqual(["cycling", "running"]);
    expect(activityShares([session("2026-12-15", 0)])).toEqual([]);
  });
});

describe("AC-05 group comparison shows own weekly totals and the group average only", () => {
  const sessions = [
    session("2026-12-09", 60, { distanceKm: 4, elevationGainM: 200, effortForLoad: 3 }),
    session("2026-12-15", 30, { distanceKm: 2, elevationGainM: 50, effortForLoad: 4 }),
  ];
  const average = (weekStartDate: string): GroupWeekAverage => ({
    weekStart: weekStartDate,
    minutes: 100,
    distanceKm: 8,
    ascentM: 400,
    load: 500,
  });

  it("is absent unless the member turned it on", () => {
    const view = buildAnalysis({ sessions, range: "4w", today: TODAY, groupAverages: null });
    expect(view.comparison).toBeNull();
  });

  it("lists the weeks of the range with own totals next to the group average", () => {
    const view = buildAnalysis({
      sessions,
      range: "7d",
      today: TODAY,
      groupAverages: [average("2026-12-07"), average("2026-12-14")],
    });
    expect(view.comparison?.available).toBe(true);
    expect(view.comparison?.weeks).toEqual([
      {
        weekStart: "2026-12-07",
        own: { minutes: 60, distanceKm: 4, ascentM: 200, load: 180 },
        group: { minutes: 100, distanceKm: 8, ascentM: 400, load: 500 },
      },
      {
        weekStart: "2026-12-14",
        own: { minutes: 30, distanceKm: 2, ascentM: 50, load: 120 },
        group: { minutes: 100, distanceKm: 8, ascentM: 400, load: 500 },
      },
    ]);
  });

  it("carries no individual: only own totals and group averages exist in the result", () => {
    const view = buildAnalysis({
      sessions,
      range: "4w",
      today: TODAY,
      groupAverages: [average("2026-12-14")],
    });
    const json = JSON.stringify(view.comparison);
    for (const week of view.comparison?.weeks ?? []) {
      expect(Object.keys(week).sort()).toEqual(["group", "own", "weekStart"]);
      expect(Object.keys(week.own).sort()).toEqual(["ascentM", "distanceKm", "load", "minutes"]);
      if (week.group) {
        expect(Object.keys(week.group).sort()).toEqual([
          "ascentM",
          "distanceKm",
          "load",
          "minutes",
        ]);
      }
    }
    expect(json).not.toMatch(/user|member|name|count/i);
  });

  it("a week without a shareable average has no group side, and none at all is unavailable", () => {
    const partial = buildComparison(
      sessions,
      ["2026-12-07", "2026-12-14"],
      [average("2026-12-14")],
    );
    expect(partial.weeks[0]?.group).toBeNull();
    expect(partial.available).toBe(true);
    const none = buildComparison(sessions, ["2026-12-14"], []);
    expect(none.available).toBe(false);
    expect(none.weeks[0]?.group).toBeNull();
  });

  it("covers the calendar weeks a range touches", () => {
    expect(comparisonWeeks("7d", sessions, TODAY)).toEqual(["2026-12-07", "2026-12-14"]);
  });

  it("the small-count minimum is three members", () => {
    expect(GROUP_AVERAGE_MIN_MEMBERS).toBe(3);
  });
});
