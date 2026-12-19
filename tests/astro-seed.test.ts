import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isAstroPose } from "@/domain/astro";
import { ASTRO_LINE_MAX_LENGTH, ASTRO_SITUATIONS, minimumLines } from "@/domain/astro-lines";
import { canonicalVideoUrl, parseYouTubeVideoId } from "@/domain/motivation";
import { SEED_TABLES, parseSeedFile, seedDefaults } from "@/domain/seed";
import { runSeed, type SeedStore } from "@/server/seed/run-seed";

// REQ-017 AC-03 and AC-05: the launch Astro lines and starter pep talks are versioned seed files
// (AQ-5). Names start with the acceptance criterion they verify.
function load(name: string) {
  return parseSeedFile(
    JSON.parse(readFileSync(join(process.cwd(), "content/seed", name), "utf8")),
    name,
  );
}

const astro = load("astro-lines.json");
const motivation = load("motivation-items.json");
const lines = astro.rows as unknown as {
  seed_key: string;
  situation: string;
  body: string;
  pose: string;
  active: boolean;
}[];

describe("REQ-017 launch Astro lines (FR-12.1, FR-12.5)", () => {
  it("AC-03 seed the astro_lines table, through the add-only seed contract", () => {
    expect(astro.table).toBe("astro_lines");
    expect(SEED_TABLES.astro_lines.columns).toContain("pose");
    for (const line of lines) {
      expect(Object.keys(line).sort()).toEqual(["active", "body", "pose", "seed_key", "situation"]);
    }
  });

  it("AC-03 every situation has at least five lines, and logging, badges, and goals at least ten", () => {
    for (const situation of ASTRO_SITUATIONS) {
      const count = lines.filter((l) => l.situation === situation && l.active).length;
      expect(count, situation).toBeGreaterThanOrEqual(minimumLines(situation));
    }
    expect(minimumLines("logging")).toBe(10);
    expect(minimumLines("home")).toBe(5);
  });

  it("AC-03 every line is a known situation, a known pose, short, and live", () => {
    for (const line of lines) {
      expect(ASTRO_SITUATIONS as readonly string[], line.seed_key).toContain(line.situation);
      expect(isAstroPose(line.pose), line.seed_key).toBe(true);
      expect(line.body.length, line.seed_key).toBeLessThanOrEqual(ASTRO_LINE_MAX_LENGTH);
      expect(line.body.trim(), line.seed_key).toBe(line.body);
      expect(line.active).toBe(true);
    }
  });

  it("AC-03 no two lines share the same text within a situation", () => {
    const seen = new Set<string>();
    for (const line of lines) {
      const key = `${line.situation}:${line.body}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it("AC-03 the tone is warm and shame-free, and Astro is they/them", () => {
    // Words that judge, guilt, scold, or sound medical. Astro is never any of these (FR-12.2).
    const shaming =
      /\b(lazy|slack|slacker|failed|failure|fail|disappoint\w*|guilt\w*|shame\w*|behind|should have|missed|excuses?|pathetic|weak|fat|lose weight|diagnos\w*|doctor|injur\w*|cure|treat\w*|pain)\b/i;
    const gendered = /\b(he|she|him|her|hers|his|himself|herself)\b/i;
    for (const line of lines) {
      expect(line.body, line.seed_key).not.toMatch(shaming);
      expect(line.body, line.seed_key).not.toMatch(gendered);
    }
    for (const row of motivation.rows as { seed_key: string; body: string }[]) {
      expect(row.body, row.seed_key).not.toMatch(gendered);
      expect(row.body, row.seed_key).not.toMatch(
        /\b(lazy|failed|guilt\w*|shame\w*|disappoint\w*)\b/i,
      );
    }
  });

  it("AC-03 lines are plain text: no markup, no links, no placeholders", () => {
    for (const line of lines) {
      expect(line.body, line.seed_key).not.toMatch(/[<>]|https?:|www\.|\{|\}|&\w+;/);
    }
  });
});

describe("REQ-017 launch pep talks (FR-7.17)", () => {
  const rows = motivation.rows as {
    seed_key: string;
    kind: string;
    body: string;
    attribution: string | null;
    video_url: string | null;
    mood_tags: string[];
  }[];

  const pepTalks = rows.filter((row) => row.kind === "pep_talk");

  it("AC-03 seed exactly the ten starter Astro pep talks", () => {
    expect(motivation.table).toBe("motivation_items");
    expect(pepTalks).toHaveLength(10);
    for (const row of pepTalks) {
      expect(row.attribution).toBeNull();
      expect(row.video_url).toBeNull();
    }
  });

  it("AC-03 holds no quote until the owner supplies and verifies it (DEC-003)", () => {
    expect(rows.some((row) => row.kind === "quote")).toBe(false);
  });

  it("AC-03 holds only owner-supplied videos, each stored as a canonical YouTube watch link (SC-009)", () => {
    const videos = rows.filter((row) => row.kind === "video");
    for (const row of videos) {
      const id = parseYouTubeVideoId(row.video_url);
      expect(id, row.seed_key).not.toBeNull();
      expect(row.video_url, row.seed_key).toBe(canonicalVideoUrl(id as string));
    }
    expect(rows.length).toBe(pepTalks.length + videos.length);
  });

  it("AC-03 mood tags are ones the database accepts", () => {
    const allowed = ["tired", "no_time", "bad_weather", "sore_muscles", "just_lazy"];
    for (const row of rows) for (const tag of row.mood_tags) expect(allowed).toContain(tag);
  });
});

describe("REQ-017 AC-05 seeding is add-only", () => {
  /** A store that behaves like ON CONFLICT DO NOTHING on the conflict column. */
  function memoryStore(existing: Record<string, unknown>[] = []) {
    const rows = [...existing];
    const store: SeedStore = {
      insertMissing: vi.fn(async (_table, conflictColumn, incoming) => {
        let added = 0;
        for (const row of incoming) {
          if (rows.some((r) => r[conflictColumn] === row[conflictColumn])) continue;
          rows.push(row);
          added++;
        }
        return added;
      }),
    };
    return { rows, store };
  }

  it("AC-05 a first run adds every line, a second run adds nothing", async () => {
    const { rows, store } = memoryStore();
    const first = await runSeed([astro], store);
    expect(first.astro_lines).toEqual({ inserted: lines.length, skipped: 0 });
    const second = await runSeed([astro], store);
    expect(second.astro_lines).toEqual({ inserted: 0, skipped: lines.length });
    expect(rows).toHaveLength(lines.length);
  });

  it("AC-05 an Organizer's edited or removed line is never overwritten or restored by the seed", async () => {
    const edited = { seed_key: "logging-01", situation: "logging", body: "Edited by an Organizer" };
    const { rows, store } = memoryStore([edited]);
    const report = await runSeed([astro], store);
    expect(rows.find((r) => r.seed_key === "logging-01")).toEqual(edited);
    expect(report.astro_lines?.skipped).toBe(1);
    expect(report.astro_lines?.inserted).toBe(lines.length - 1);
  });

  it("AC-05 a line added by a later seed version is the only one inserted", async () => {
    const { rows, store } = memoryStore();
    await runSeed([astro], store);
    const later = {
      ...astro,
      rows: [
        ...astro.rows,
        { seed_key: "home-99", situation: "home", body: "A new line.", pose: "wave", active: true },
      ],
    };
    const report = await runSeed([later], store);
    expect(report.astro_lines).toEqual({ inserted: 1, skipped: lines.length });
    expect(rows).toHaveLength(lines.length + 1);
  });

  it("AC-05 the seed cannot set ids, timestamps, or approval, and keeps a line's key unique", () => {
    const row = { seed_key: "x-1", situation: "home", body: "Hi", pose: "wave", active: true };
    expect(() =>
      parseSeedFile({ version: 1, table: "astro_lines", rows: [{ ...row, id: "1" }] }),
    ).toThrow();
    expect(() =>
      parseSeedFile({ version: 1, table: "astro_lines", rows: [{ ...row, created_at: "x" }] }),
    ).toThrow();
    expect(() => parseSeedFile({ version: 1, table: "astro_lines", rows: [row, row] })).toThrow();
    expect(seedDefaults("astro_lines", "2026-12-12T00:00:00.000Z")).toEqual({});
  });

  it("AC-05 seeded pep talks go live approved, with no member attribution", () => {
    const defaults = seedDefaults("motivation_items", "2026-12-12T00:00:00.000Z");
    expect(defaults).toEqual({ status: "approved", approved_at: "2026-12-12T00:00:00.000Z" });
    for (const row of motivation.rows) expect(row).not.toHaveProperty("suggested_by");
  });
});
