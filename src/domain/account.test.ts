import { describe, expect, it } from "vitest";
import {
  buildMemberExport,
  EXPORT_FORMAT_VERSION,
  exportFilename,
  isConfirmed,
  serializeExport,
} from "./account";

const NOW = new Date("2026-12-16T10:30:00Z");

const activity = {
  activity_date: "2026-12-10",
  activity_type: "running" as const,
  duration_minutes: 45,
  distance_km: "7.5" as unknown as number,
  elevation_gain_m: null,
  effort: 6,
  notes: "Easy loop",
  imported: false,
  only_totals: true,
  created_at: "2026-12-10T18:00:00Z",
};

describe("REQ-018 export file", () => {
  it("AC-01 holds the member's activities, goals, and favorites, copied field by field", () => {
    const leaky = {
      ...activity,
      id: "row-id",
      user_id: "member-id",
      email: "x@example.test",
    };
    const file = buildMemberExport(
      {
        activities: [leaky],
        goals: [
          {
            metric: "hours",
            target: "5.50" as unknown as number,
            paused: false,
            created_at: "2026-12-01T08:00:00Z",
          },
        ],
        favorites: [
          {
            saved_at: "2026-12-05T08:00:00Z",
            kind: "quote",
            body: "Keep going",
            attribution: null,
            video_url: null,
          },
        ],
      },
      NOW,
    );
    expect(file).toEqual({
      formatVersion: EXPORT_FORMAT_VERSION,
      exportedAt: "2026-12-16T10:30:00.000Z",
      activities: [
        {
          date: "2026-12-10",
          type: "running",
          durationMinutes: 45,
          distanceKm: 7.5,
          elevationGainM: null,
          effort: 6,
          notes: "Easy loop",
          imported: false,
          onlyTotals: true,
          createdAt: "2026-12-10T18:00:00Z",
        },
      ],
      goals: [{ metric: "hours", target: 5.5, paused: false, createdAt: "2026-12-01T08:00:00Z" }],
      favorites: [
        {
          savedAt: "2026-12-05T08:00:00Z",
          kind: "quote",
          text: "Keep going",
          attribution: null,
          videoUrl: null,
        },
      ],
    });
    const json = serializeExport(file);
    for (const secret of ["row-id", "member-id", "x@example.test", "user_id"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("AC-01 keeps a missing distance as null and an empty member as three empty lists", () => {
    const file = buildMemberExport(
      { activities: [{ ...activity, distance_km: null }], goals: [], favorites: [] },
      NOW,
    );
    expect(file.activities[0]?.distanceKm).toBeNull();
    const empty = buildMemberExport({ activities: [], goals: [], favorites: [] }, NOW);
    expect([empty.activities, empty.goals, empty.favorites]).toEqual([[], [], []]);
  });

  it("serializes as readable JSON that ends with a newline and parses back", () => {
    const file = buildMemberExport({ activities: [], goals: [], favorites: [] }, NOW);
    const json = serializeExport(file);
    expect(json.endsWith("\n")).toBe(true);
    expect(JSON.parse(json)).toEqual(file);
  });

  it("names the download from the date only", () => {
    expect(exportFilename(NOW)).toBe("gams-gone-wild-export-2026-12-16.json");
  });
});

describe("REQ-018 confirmation", () => {
  it("AC-02 only an explicit yes confirms", () => {
    expect(isConfirmed("yes")).toBe(true);
    for (const value of [null, undefined, "", "no", "YES", "true", true, 1, ["yes"]]) {
      expect(isConfirmed(value)).toBe(false);
    }
  });
});
