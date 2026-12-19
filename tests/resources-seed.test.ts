import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  RESOURCE_CATEGORIES,
  RESOURCE_DESCRIPTION_MAX_LENGTH,
  RESOURCE_TITLE_MAX_LENGTH,
  RESOURCE_URL_MAX_LENGTH,
} from "@/domain/resources";
import { SEED_TABLES, parseSeedFile } from "@/domain/seed";

// DEC-003 / FR-8.8: the launch resources are a versioned seed file (AQ-5). Names start with the
// requirement they verify. The file does not have to cover all six categories: Organizers add
// further resources at runtime (FR-12.6), and the launch gate counts the database.
const file = parseSeedFile(
  JSON.parse(readFileSync(join(process.cwd(), "content/seed/resources.json"), "utf8")),
  "resources.json",
);
const rows = file.rows as unknown as {
  seed_key: string;
  category: string;
  title: string;
  description: string;
  url: string;
}[];

describe("DEC-003 launch resources seed file (FR-8.8)", () => {
  it("seeds the resources table with only columns the seed contract allows", () => {
    expect(file.table).toBe("resources");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([...SEED_TABLES.resources.columns].sort());
    }
  });

  it("every row has a unique key and a known category", () => {
    expect(new Set(rows.map((r) => r.seed_key)).size).toBe(rows.length);
    for (const row of rows) {
      expect(RESOURCE_CATEGORIES as readonly string[], row.seed_key).toContain(row.category);
    }
  });

  it("every title, description, and address is within the limits an Organizer would face", () => {
    for (const row of rows) {
      expect(row.title.length, row.seed_key).toBeLessThanOrEqual(RESOURCE_TITLE_MAX_LENGTH);
      expect(row.description.length, row.seed_key).toBeLessThanOrEqual(
        RESOURCE_DESCRIPTION_MAX_LENGTH,
      );
      expect(row.url.length, row.seed_key).toBeLessThanOrEqual(RESOURCE_URL_MAX_LENGTH);
    }
  });

  it("every address is https and carries no tracking parameters (SC-010)", () => {
    for (const row of rows) {
      const url = new URL(row.url);
      expect(url.protocol, row.seed_key).toBe("https:");
      expect(url.search, row.seed_key).toBe("");
    }
  });
});
