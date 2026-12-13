import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readCatalogue } from "@/domain/badges";
import type { BadgeCatalogueRow } from "@/domain/records";
import { parseSeedFile } from "@/domain/seed";

// REQ-012 AC-03, FR-5.13: the launch catalogue is a versioned seed file (AQ-5). Every row must be
// a valid, in-range rule, so the engine can use all of them.
const seed = parseSeedFile(
  JSON.parse(readFileSync(join(process.cwd(), "content/seed/badge-catalogue.json"), "utf8")),
  "badge-catalogue.json",
);
const rows = seed.rows as unknown as BadgeCatalogueRow[];

describe("REQ-012 launch badge catalogue (FR-5.13)", () => {
  it("AC-03 seeds the badge_catalogue table", () => {
    expect(seed.table).toBe("badge_catalogue");
  });

  it("AC-03 every launch badge is a valid, in-range rule", () => {
    expect(readCatalogue(rows)).toHaveLength(rows.length);
  });

  it("AC-03 holds the complete starting catalogue, family by family", () => {
    const count = (family: string) => rows.filter((r) => r.family === family).length;
    expect(count("consistency")).toBe(7);
    expect(count("climbing")).toBe(7);
    expect(count("distance_time")).toBe(7);
    expect(count("variety")).toBe(3);
    expect(count("one_off")).toBe(7);
    expect(count("group")).toBe(7);
    expect(rows).toHaveLength(38);
  });

  it("AC-03 uses the specified launch thresholds", () => {
    const threshold = (key: string) => Number(rows.find((r) => r.key === key)?.threshold);
    expect(
      ["molehill", "first-rifugio", "seceda", "tre-cime", "marmolada", "mont-blanc", "everest"].map(
        threshold,
      ),
    ).toEqual([500, 1000, 2519, 2999, 3343, 4806, 8849]);
    expect(["club-50-km", "club-100-km", "club-250-km"].map(threshold)).toEqual([50, 100, 250]);
    expect(["hours-in-10", "hours-in-25", "hours-in-50", "hours-in-100"].map(threshold)).toEqual([
      10, 25, 50, 100,
    ]);
    expect(["habit-hiker", "summit-habit", "unstoppable"].map(threshold)).toEqual([4, 8, 12]);
    expect(["group-summit-1", "group-summit-2", "group-summit-3"].map(threshold)).toEqual([
      10000, 25000, 50000,
    ]);
    expect(["team-hours-1", "team-hours-2"].map(threshold)).toEqual([100, 250]);
    expect(threshold("welcome-back")).toBe(14);
    expect(threshold("full-alpine-toolbox")).toBe(7);
    expect(threshold("cheerleader")).toBe(10);
  });

  it("keeps keys unique and the display order strictly increasing", () => {
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    const orders = rows.map((r) => r.sort_order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(new Set(orders).size).toBe(rows.length);
  });
});
