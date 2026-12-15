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

describe("seed values are checked like the same content elsewhere (REQ-025 AC-04, SC-009, SC-016)", () => {
  const one = (table: string, row: Record<string, unknown>) =>
    parseSeedFile({ version: 1, table, rows: [{ seed_key: "k", ...row }] }).rows[0];

  it("AC-04 a resource address is stored in its checked form, and an unsafe one is refused", () => {
    expect(one("resources", { url: "https://www.example.org/a#top" })?.url).toBe(
      "https://www.example.org/a",
    );
    expect(() => one("resources", { url: "javascript:alert(1)" })).toThrow(/"url"/);
  });

  it("AC-04 a seeded video is a YouTube link stored in canonical form, and only a video has one", () => {
    expect(
      one("motivation_items", {
        kind: "video",
        body: "x",
        video_url: "https://youtu.be/dQw4w9WgXcQ",
      })?.video_url,
    ).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(() => one("motivation_items", { kind: "video", body: "x" })).toThrow(/video_url/);
    expect(() =>
      one("motivation_items", {
        kind: "quote",
        body: "x",
        video_url: "https://youtu.be/dQw4w9WgXcQ",
      }),
    ).toThrow(/video_url/);
    expect(() => one("motivation_items", { mood_tags: ["tired", "bogus"] })).toThrow(/mood_tags/);
  });

  it("AC-04 a badge threshold must be in range for its criterion", () => {
    const badge = (row: Record<string, unknown>) =>
      parseSeedFile({ version: 1, table: "badge_catalogue", rows: [{ key: "b", ...row }] });
    expect(() =>
      badge({ family: "consistency", criterion: "sessions_total", threshold: 5 }),
    ).not.toThrow();
    expect(() => badge({ criterion: "sessions_total", threshold: 1e9 })).toThrow(/threshold/);
    expect(() => badge({ criterion: "sessions_total", threshold: 1.5 })).toThrow(/threshold/);
    expect(() => badge({ criterion: "sessions_total" })).toThrow(/threshold/);
    expect(() => badge({ family: "group", criterion: "sessions_total", threshold: 1 })).toThrow(
      /family/,
    );
    expect(() => badge({ criterion: "nope", threshold: 1 })).toThrow(/criterion/);
  });

  it("AC-04 astro lines need a known situation and pose and a bounded plain body", () => {
    expect(() => one("astro_lines", { situation: "nowhere" })).toThrow(/situation/);
    expect(() => one("astro_lines", { pose: "backflip" })).toThrow(/pose/);
    expect(() => one("astro_lines", { body: "x".repeat(201) })).toThrow(/body/);
    expect(() => one("astro_lines", { body: "a\u0000b" })).toThrow(/body/);
  });
});
