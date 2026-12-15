import { describe, expect, it } from "vitest";
import { ASTRO_POSES } from "./astro";
import {
  ASTRO_LINE_MAX_LENGTH,
  ASTRO_MIN_LINES,
  ASTRO_MIN_LINES_RICH,
  ASTRO_RECENT_LIMIT,
  ASTRO_SITUATIONS,
  astroPresentation,
  isAstroLineId,
  isAstroSituation,
  minimumLines,
  parseAstroLineEntry,
  pickAstroLine,
  rememberShown,
  situationCoverage,
  toAstroLineAdminView,
  toAstroLineView,
  type AstroLineRow,
  type AstroLineView,
  type AstroMomentKind,
} from "./astro-lines";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function lines(count: number, situation: AstroLineView["situation"] = "logging"): AstroLineView[] {
  return Array.from({ length: count }, (_, i) => ({
    id: id(i + 1),
    situation,
    body: `Line ${i + 1}`,
    pose: null,
  }));
}

/** A random source that walks through the given values, then repeats the last. */
function sequence(...values: number[]) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)] as number;
}

describe("REQ-017 AC-01 random eligible line, never one of the last five", () => {
  it("AC-01 picks only from the situation asked for", () => {
    const pool = [
      ...lines(3, "badge"),
      ...lines(3, "goal").map((l, i) => ({ ...l, id: id(10 + i) })),
    ];
    for (const r of [0, 0.4, 0.99]) {
      expect(pickAstroLine(pool, "badge", [], () => r)?.situation).toBe("badge");
    }
  });

  it("AC-01 returns null when the situation has no line", () => {
    expect(pickAstroLine(lines(3, "badge"), "goal", [], () => 0)).toBeNull();
    expect(pickAstroLine([], "goal", [], () => 0)).toBeNull();
  });

  it("AC-01 uses the random source to choose among the eligible lines", () => {
    const pool = lines(4);
    expect(pickAstroLine(pool, "logging", [], () => 0)?.id).toBe(id(1));
    expect(pickAstroLine(pool, "logging", [], () => 0.5)?.id).toBe(id(3));
    expect(pickAstroLine(pool, "logging", [], () => 0.999)?.id).toBe(id(4));
  });

  it("AC-01 never returns an out-of-range line for a random value of 1 or more", () => {
    expect(pickAstroLine(lines(4), "logging", [], () => 1)?.id).toBe(id(4));
  });

  it("AC-01 never repeats any of the last five shown lines", () => {
    const pool = lines(12);
    let recent: string[] = [];
    const seen: string[] = [];
    for (let step = 0; step < 300; step++) {
      const picked = pickAstroLine(pool, "logging", recent, Math.random);
      expect(picked).not.toBeNull();
      const lastFive = recent.slice(0, ASTRO_RECENT_LIMIT);
      expect(lastFive).not.toContain(picked?.id);
      recent = rememberShown(recent, (picked as AstroLineView).id);
      seen.push((picked as AstroLineView).id);
    }
    // Over many picks every line gets its turn, so the choice is random and not stuck.
    expect(new Set(seen).size).toBe(12);
  });

  it("AC-01 with exactly six lines the only choice is the one line not among the last five", () => {
    const pool = lines(6);
    const recent = [id(1), id(2), id(3), id(4), id(5)];
    for (const r of [0, 0.5, 0.99]) {
      expect(pickAstroLine(pool, "logging", recent, () => r)?.id).toBe(id(6));
    }
  });

  it("AC-01 ignores shown lines beyond the newest five", () => {
    const pool = lines(7);
    const recent = [id(1), id(2), id(3), id(4), id(5), id(6)];
    const picked = new Set(
      [0, 0.3, 0.6, 0.99].map((r) => pickAstroLine(pool, "logging", recent, () => r)?.id),
    );
    expect(picked).toEqual(new Set([id(6), id(7)]));
  });

  it("AC-01 with five or fewer lines it still avoids the line shown last", () => {
    const pool = lines(5);
    const recent = [id(3), id(1), id(2), id(4), id(5)];
    for (const r of [0, 0.25, 0.5, 0.75, 0.99]) {
      expect(pickAstroLine(pool, "logging", recent, () => r)?.id).not.toBe(id(3));
    }
  });

  it("AC-01 a situation with a single line shows it again", () => {
    expect(pickAstroLine(lines(1), "logging", [id(1)], () => 0)?.id).toBe(id(1));
  });

  it("AC-01 remembers the newest five, newest first, without duplicates", () => {
    let recent: string[] = [];
    for (const n of [1, 2, 3, 4, 5, 6, 7]) recent = rememberShown(recent, id(n));
    expect(recent).toEqual([id(7), id(6), id(5), id(4), id(3)]);
    expect(rememberShown(recent, id(5))).toEqual([id(5), id(7), id(6), id(4), id(3)]);
    expect(recent).toHaveLength(ASTRO_RECENT_LIMIT);
  });

  it("AC-01 a second pick that follows the first avoids it", () => {
    const pool = lines(8);
    const random = sequence(0, 0, 0, 0);
    let recent: string[] = [];
    for (let i = 0; i < 4; i++) {
      const picked = pickAstroLine(pool, "logging", recent, random) as AstroLineView;
      expect(recent).not.toContain(picked.id);
      recent = rememberShown(recent, picked.id);
    }
  });
});

describe("REQ-017 AC-02 Quiet Astro", () => {
  const kinds: AstroMomentKind[] = ["message", "celebration", "confirmation", "error"];

  it("AC-02 without Quiet Astro everything shows in full", () => {
    for (const kind of kinds) {
      for (const situation of [...ASTRO_SITUATIONS, undefined]) {
        expect(astroPresentation(false, kind, situation)).toBe("full");
      }
    }
  });

  it("AC-02 errors and confirmations always stay in full", () => {
    for (const situation of [...ASTRO_SITUATIONS, undefined]) {
      expect(astroPresentation(true, "error", situation)).toBe("full");
      expect(astroPresentation(true, "confirmation", situation)).toBe("full");
    }
  });

  it("AC-02 a non-error celebration becomes small, in every situation", () => {
    for (const situation of [...ASTRO_SITUATIONS, undefined]) {
      expect(astroPresentation(true, "celebration", situation)).toBe("small");
    }
  });

  it("AC-02 flavour messages disappear, messages that guide the member stay", () => {
    for (const situation of ["home", "countdown", "analysis", "trend"] as const) {
      expect(astroPresentation(true, "message", situation)).toBe("hidden");
    }
    for (const situation of ["empty", "motivation", "rest", "welcome", "loading"] as const) {
      expect(astroPresentation(true, "message", situation)).toBe("full");
    }
    expect(astroPresentation(true, "message", undefined)).toBe("full");
  });
});

describe("REQ-017 AC-04 Organizer edits", () => {
  const valid = { situation: "logging", body: "  Nice one!  ", pose: "cheer", active: "on" };

  it("AC-04 accepts a well-formed line, trimmed", () => {
    expect(parseAstroLineEntry(valid)).toEqual({
      ok: true,
      value: { situation: "logging", body: "Nice one!", pose: "cheer", active: true },
    });
  });

  it("AC-04 a blank pose means no pose; an unchecked box means not live", () => {
    const parsed = parseAstroLineEntry({ ...valid, pose: "", active: null });
    expect(parsed).toEqual({
      ok: true,
      value: { situation: "logging", body: "Nice one!", pose: null, active: false },
    });
    const missing = parseAstroLineEntry({ ...valid, pose: undefined, active: "yes" });
    expect(missing.ok && missing.value.pose).toBeNull();
    expect(missing.ok && missing.value.active).toBe(false);
  });

  it("AC-04 every one of the fourteen situations and twelve poses is accepted", () => {
    for (const situation of ASTRO_SITUATIONS) {
      expect(parseAstroLineEntry({ ...valid, situation }).ok).toBe(true);
    }
    for (const pose of ASTRO_POSES) {
      expect(parseAstroLineEntry({ ...valid, pose }).ok).toBe(true);
    }
  });

  it("AC-04 rejects an unknown situation, pose, or a non-text value, naming the field", () => {
    expect(parseAstroLineEntry({ ...valid, situation: "weather" })).toEqual({
      ok: false,
      errors: { situation: "invalid" },
    });
    expect(parseAstroLineEntry({ ...valid, situation: 7 }).ok).toBe(false);
    expect(parseAstroLineEntry({ ...valid, pose: "../secret" })).toEqual({
      ok: false,
      errors: { pose: "invalid" },
    });
    expect(parseAstroLineEntry({ ...valid, pose: "constructor" }).ok).toBe(false);
    expect(parseAstroLineEntry({ ...valid, pose: 3 }).ok).toBe(true); // not text: treated as no pose
  });

  it("AC-04 rejects an empty, overlong, or control-character line", () => {
    for (const body of [
      "",
      "   ",
      "x".repeat(ASTRO_LINE_MAX_LENGTH + 1),
      "two\nlines",
      "a\u0000b",
      "del\u007f",
      null,
      5,
    ]) {
      expect(parseAstroLineEntry({ ...valid, body })).toEqual({
        ok: false,
        errors: { body: "invalid" },
      });
    }
    expect(parseAstroLineEntry({ ...valid, body: "x".repeat(ASTRO_LINE_MAX_LENGTH) }).ok).toBe(
      true,
    );
  });

  it("AC-04 reports every invalid field at once", () => {
    expect(parseAstroLineEntry({ situation: "", body: "", pose: "zzz", active: "on" })).toEqual({
      ok: false,
      errors: { situation: "invalid", body: "invalid", pose: "invalid" },
    });
  });

  it("AC-04 unsafe text is kept as plain text, never interpreted", () => {
    const body = `<img src=x onerror=alert(1)> <script>alert(1)</script> javascript:alert(1)`;
    const parsed = parseAstroLineEntry({ ...valid, body });
    expect(parsed.ok && parsed.value.body).toBe(body);
  });

  it("AC-04 line ids are UUIDs only", () => {
    expect(isAstroLineId(id(1))).toBe(true);
    for (const bad of ["", "x", `${id(1)}' or '1'='1`, 4, null, undefined]) {
      expect(isAstroLineId(bad)).toBe(false);
    }
  });

  it("AC-04 recognises situations by exact key", () => {
    expect(isAstroSituation("not_found")).toBe(true);
    for (const bad of ["Home", "toString", "", 1, null]) expect(isAstroSituation(bad)).toBe(false);
  });
});

describe("REQ-017 views and coverage", () => {
  const row: AstroLineRow = {
    id: id(1),
    situation: "badge",
    body: "Shiny!",
    pose: "celebrate",
    active: false,
  };

  it("shapes a member view without the active flag or any extra column", () => {
    const stored = { ...row, seed_key: "badge-01", created_at: "2026-12-12" };
    expect(toAstroLineView(stored)).toEqual({
      id: id(1),
      situation: "badge",
      body: "Shiny!",
      pose: "celebrate",
    });
    expect(toAstroLineAdminView(stored)).toEqual({ ...toAstroLineView(row), active: false });
  });

  it("FR-12.5 the minimums are five lines, and ten for logging, badges, and goals", () => {
    expect(ASTRO_MIN_LINES).toBe(5);
    expect(ASTRO_MIN_LINES_RICH).toBe(10);
    for (const situation of ASTRO_SITUATIONS) {
      const rich = ["logging", "badge", "goal"].includes(situation);
      expect(minimumLines(situation)).toBe(rich ? 10 : 5);
    }
  });

  it("counts only live lines per situation, in situation order", () => {
    const rows = [
      { situation: "badge", active: true },
      { situation: "badge", active: false },
      { situation: "home", active: true },
    ] as const;
    const coverage = situationCoverage(rows);
    expect(coverage.map((c) => c.situation)).toEqual([...ASTRO_SITUATIONS]);
    expect(coverage.find((c) => c.situation === "badge")).toEqual({
      situation: "badge",
      live: 1,
      minimum: 10,
    });
    expect(coverage.find((c) => c.situation === "home")?.live).toBe(1);
    expect(coverage.find((c) => c.situation === "goal")?.live).toBe(0);
  });
});
