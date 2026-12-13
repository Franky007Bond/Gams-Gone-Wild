import { describe, expect, it } from "vitest";
import { SeedFileError, isSeedTable, parseSeedFile, seedDefaults } from "./seed";

const valid = {
  version: 1,
  table: "astro_lines",
  rows: [{ seed_key: "welcome-1", situation: "welcome", body: "Hi!" }],
};

describe("seed-file contract (REQ-006 AC-02)", () => {
  it("AC-02 accepts a well-formed seed file", () => {
    expect(parseSeedFile(valid).rows).toHaveLength(1);
  });

  it("AC-02 rejects unknown tables, versions, and shapes", () => {
    expect(() => parseSeedFile(null)).toThrow(SeedFileError);
    expect(() => parseSeedFile({ ...valid, version: 2 })).toThrow(/version/);
    expect(() => parseSeedFile({ ...valid, table: "profiles" })).toThrow(/unknown table/);
    expect(() => parseSeedFile({ ...valid, rows: "nope" })).toThrow(/array/);
    expect(() => parseSeedFile({ ...valid, rows: [42] })).toThrow(/object/);
  });

  it("AC-02 a seed cannot set server-owned columns such as id, status, or attribution (SC-016)", () => {
    for (const column of ["id", "status", "approved_at", "suggested_by", "reviewed_by"]) {
      const file = { ...valid, table: "resources", rows: [{ seed_key: "r1", [column]: "x" }] };
      expect(() => parseSeedFile(file)).toThrow(/unsupported column/);
    }
  });

  it("AC-02 every row needs a unique non-empty conflict key", () => {
    expect(() => parseSeedFile({ ...valid, rows: [{ body: "no key" }] })).toThrow(/seed_key/);
    expect(() => parseSeedFile({ ...valid, rows: [{ seed_key: "  " }] })).toThrow(/seed_key/);
    const dup = { ...valid, rows: [{ seed_key: "a" }, { seed_key: "a" }] };
    expect(() => parseSeedFile(dup)).toThrow(/duplicate/);
  });

  it("AC-02 uses key as the conflict column for the badge catalogue", () => {
    const file = {
      version: 1,
      table: "badge_catalogue",
      rows: [{ key: "first-steps", name: "First Steps" }],
    };
    expect(parseSeedFile(file).rows[0]).toEqual({ key: "first-steps", name: "First Steps" });
  });

  it("AC-02 recognises seedable tables and sets live defaults only for approved-content tables", () => {
    expect(isSeedTable("resources")).toBe(true);
    expect(isSeedTable("toString")).toBe(false);
    expect(isSeedTable(5)).toBe(false);
    const now = "2026-12-12T00:00:00.000Z";
    expect(seedDefaults("resources", now)).toEqual({ status: "approved", approved_at: now });
    expect(seedDefaults("motivation_items", now)).toEqual({ status: "approved", approved_at: now });
    expect(seedDefaults("astro_lines", now)).toEqual({});
    expect(seedDefaults("badge_catalogue", now)).toEqual({});
  });
});
