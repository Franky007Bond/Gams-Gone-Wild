import { describe, expect, it } from "vitest";
import { buildRecapWeek } from "./recap";
import type { TrainingSession } from "./training";

// Sunday. The recapped week is Monday 2026-12-14 to Sunday 2026-12-20.
const SUNDAY = "2026-12-20";

function session(date: string, minutes: number, extra: Partial<TrainingSession> = {}) {
  return {
    date,
    type: "hiking_walking",
    durationMinutes: minutes,
    distanceKm: null,
    elevationGainM: null,
    effortForLoad: 1,
    effortEstimated: false,
    ...extra,
  } satisfies TrainingSession;
}

describe("buildRecapWeek (FR-9.3)", () => {
  it("covers Monday to Sunday of the week that contains the day", () => {
    const week = buildRecapWeek([], "2026-12-16");
    expect(week.weekStart).toBe("2026-12-14");
    expect(week.weekEnd).toBe("2026-12-20");
  });

  it("sums only the sessions inside that week, edges included", () => {
    const week = buildRecapWeek(
      [
        session("2026-12-13", 500, { distanceKm: 50 }),
        session("2026-12-14", 60, { distanceKm: 4.5, elevationGainM: 300 }),
        session("2026-12-20", 30, { distanceKm: 2, elevationGainM: 100 }),
        session("2026-12-21", 500, { distanceKm: 50 }),
      ],
      SUNDAY,
    );
    expect(week.totals).toEqual({ sessions: 2, minutes: 90, distanceKm: 6.5, ascentM: 400 });
  });

  it("gives a quiet week a gentle nudge, without any comparison", () => {
    const week = buildRecapWeek([session("2026-12-08", 100)], SUNDAY);
    expect(week.totals.sessions).toBe(0);
    expect(week.nudge).toBe("quiet_week");
  });

  it("uses the first-week nudge when there is no earlier week to compare with", () => {
    expect(buildRecapWeek([session("2026-12-15", 40)], SUNDAY).nudge).toBe("first_week");
  });

  it.each([
    [50, "light"],
    [100, "steady"],
    [200, "strong"],
  ] as const)("a week of %i minutes against a baseline of 100 is %s", (minutes, nudge) => {
    const week = buildRecapWeek(
      [session("2026-12-08", 100), session("2026-12-15", minutes)],
      SUNDAY,
    );
    expect(week.nudge).toBe(nudge);
  });
});
