import { describe, expect, it } from "vitest";
import { buildRecapWeek, isoWeekOf, recapIdempotencyKey } from "./recap";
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

describe("isoWeekOf (SC-014)", () => {
  it.each([
    ["2026-12-14", 2026, 51],
    ["2026-12-28", 2026, 53], // 2026 has 53 ISO weeks
    ["2025-12-29", 2026, 1], // Monday before 1 January 2026: belongs to the next ISO year
    ["2027-01-04", 2027, 1],
    ["2027-01-11", 2027, 2],
    ["2024-12-30", 2025, 1],
    ["2021-01-04", 2021, 1],
    ["2020-12-28", 2020, 53],
  ])("puts the week starting %s in ISO week %i-W%i", (monday, year, week) => {
    expect(isoWeekOf(monday)).toEqual({ year, week });
  });
});

describe("recapIdempotencyKey (SC-014)", () => {
  const ID = "11111111-1111-4111-8111-111111111111";

  it("is the same for the same member and week and differs otherwise", () => {
    const week = { year: 2026, week: 51 };
    expect(recapIdempotencyKey(ID, week)).toBe(recapIdempotencyKey(ID, { ...week }));
    expect(recapIdempotencyKey(ID, week)).toBe(`weekly-recap/2026-W51/${ID}`);
    expect(recapIdempotencyKey(ID, { year: 2026, week: 52 })).not.toBe(
      recapIdempotencyKey(ID, week),
    );
    expect(recapIdempotencyKey("22222222-2222-4222-8222-222222222222", week)).not.toBe(
      recapIdempotencyKey(ID, week),
    );
  });

  it("pads single-digit weeks", () => {
    expect(recapIdempotencyKey(ID, { year: 2027, week: 1 })).toBe(`weekly-recap/2027-W01/${ID}`);
  });
});
