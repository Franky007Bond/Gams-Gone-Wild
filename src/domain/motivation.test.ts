import { describe, expect, it } from "vitest";
import {
  MOOD_KEYS,
  RECENT_ITEMS_LIMIT,
  SUGGESTION_ATTRIBUTION_MAX_LENGTH,
  SUGGESTION_BODY_MAX_LENGTH,
  canonicalVideoUrl,
  isMoodKey,
  isMotivationItemId,
  isSuggestionKind,
  isYouTubeVideoId,
  parseRecentIds,
  parseSuggestion,
  parseYouTubeVideoId,
  pickMotivationItem,
  type MotivationRow,
} from "./motivation";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const VIDEO = "dQw4w9WgXcQ";

function row(n: number, over: Partial<MotivationRow> = {}): MotivationRow {
  return {
    id: id(n),
    kind: "pep_talk",
    body: `Item ${n}`,
    attribution: null,
    video_url: null,
    mood_tags: [],
    ...over,
  };
}

const first = () => 0;
const last = () => 0.999999;

describe("keys and ids", () => {
  it("knows the five moods, the two suggestion kinds, and uuid and video ids", () => {
    expect(MOOD_KEYS).toHaveLength(5);
    expect(isMoodKey("tired")).toBe(true);
    expect(isMoodKey("angry")).toBe(false);
    expect(isMoodKey(undefined)).toBe(false);
    expect(isSuggestionKind("video")).toBe(true);
    expect(isSuggestionKind("pep_talk")).toBe(false);
    expect(isMotivationItemId(id(1))).toBe(true);
    expect(isMotivationItemId("nope")).toBe(false);
    expect(isMotivationItemId(5)).toBe(false);
    expect(isYouTubeVideoId(VIDEO)).toBe(true);
    expect(isYouTubeVideoId("short")).toBe(false);
    expect(isYouTubeVideoId(null)).toBe(false);
  });
});

describe("SC-009 only YouTube video links read as a video id", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${VIDEO}`],
    [`https://youtube.com/watch?v=${VIDEO}&t=10`],
    [`https://m.youtube.com/watch?v=${VIDEO}`],
    [`https://youtu.be/${VIDEO}`],
    [`https://www.youtube.com/embed/${VIDEO}`],
    [`  https://YOUTU.BE/${VIDEO}  `],
  ])("accepts %s", (link) => {
    expect(parseYouTubeVideoId(link)).toBe(VIDEO);
  });

  it.each([
    [`http://www.youtube.com/watch?v=${VIDEO}`],
    [`javascript:alert(1)//youtube.com/watch?v=${VIDEO}`],
    [`https://evil.example/watch?v=${VIDEO}`],
    [`https://www.youtube.com.evil.example/watch?v=${VIDEO}`],
    [`https://user:pw@www.youtube.com/watch?v=${VIDEO}`],
    [`https://www.youtube.com:8443/watch?v=${VIDEO}`],
    [`https://www.youtube.com/redirect?q=https://evil.example&v=${VIDEO}`],
    [`https://www.youtube.com/watch?v=${VIDEO}x`],
    ["https://www.youtube.com/watch"],
    [`https://youtu.be/`],
    ["not a url"],
    [""],
  ])("rejects %s", (link) => {
    expect(parseYouTubeVideoId(link)).toBeNull();
  });

  it("rejects values that are not text", () => {
    expect(parseYouTubeVideoId(undefined)).toBeNull();
    expect(parseYouTubeVideoId(42)).toBeNull();
  });

  it("builds the one canonical link", () => {
    expect(canonicalVideoUrl(VIDEO)).toBe(`https://www.youtube.com/watch?v=${VIDEO}`);
  });
});

describe("parseRecentIds", () => {
  it("keeps valid unique ids in order and drops the rest", () => {
    expect(parseRecentIds([id(1), "bad", id(1), id(2), 7])).toEqual([id(1), id(2)]);
  });

  it("caps the list and tolerates a missing one", () => {
    const many = Array.from({ length: 20 }, (_, n) => id(n + 1));
    expect(parseRecentIds(many)).toHaveLength(RECENT_ITEMS_LIMIT);
    expect(parseRecentIds(undefined)).toEqual([]);
    expect(parseRecentIds("x")).toEqual([]);
  });
});

describe("AC-01 pickMotivationItem does not repeat recent items", () => {
  const pool = [row(1), row(2), row(3), row(4)];
  const none = new Set<string>();

  it("returns nothing for an empty pool", () => {
    expect(
      pickMotivationItem({ pool: [], mood: null, recent: [], unavailable: none, random: first }),
    ).toBeNull();
  });

  it("picks from the whole pool with a random index, clamped to the list", () => {
    const pick = (random: () => number) =>
      pickMotivationItem({ pool, mood: null, recent: [], unavailable: none, random })?.id;
    expect(pick(first)).toBe(id(1));
    expect(pick(last)).toBe(id(4));
    expect(pick(() => 1)).toBe(id(4));
  });

  it("avoids every recently shown item while others exist", () => {
    for (const random of [first, last, () => 0.5]) {
      const item = pickMotivationItem({
        pool,
        mood: null,
        recent: [id(1), id(2), id(3)],
        unavailable: none,
        random,
      });
      expect(item?.id).toBe(id(4));
    }
  });

  it("when everything was shown recently, avoids only the one shown last", () => {
    for (const random of [first, last]) {
      const item = pickMotivationItem({
        pool,
        mood: null,
        recent: [id(2), id(1), id(3), id(4)],
        unavailable: none,
        random,
      });
      expect(item?.id).not.toBe(id(2));
      expect(item).not.toBeNull();
    }
  });

  it("shows the only item again when there is nothing else", () => {
    const item = pickMotivationItem({
      pool: [row(1)],
      mood: null,
      recent: [id(1)],
      unavailable: none,
      random: first,
    });
    expect(item?.id).toBe(id(1));
  });

  it("never picks an unavailable item, even as a last resort", () => {
    expect(
      pickMotivationItem({
        pool: [row(1)],
        mood: null,
        recent: [],
        unavailable: new Set([id(1)]),
        random: first,
      }),
    ).toBeNull();
  });
});

describe("AC-02 pickMotivationItem prefers the chosen mood", () => {
  const pool = [
    row(1, { mood_tags: ["tired"] }),
    row(2, { mood_tags: ["tired", "no_time"] }),
    row(3, { mood_tags: ["sore_muscles"] }),
    row(4),
  ];
  const none = new Set<string>();

  it("picks only tagged items while one is available", () => {
    for (const random of [first, last, () => 0.5]) {
      const item = pickMotivationItem({
        pool,
        mood: "tired",
        recent: [],
        unavailable: none,
        random,
      });
      expect([id(1), id(2)]).toContain(item?.id);
    }
  });

  it("falls back to any item when none carries the mood", () => {
    const item = pickMotivationItem({
      pool,
      mood: "bad_weather",
      recent: [],
      unavailable: none,
      random: last,
    });
    expect(item?.id).toBe(id(4));
  });

  it("keeps not repeating ahead of the mood when the tagged items were just shown", () => {
    const item = pickMotivationItem({
      pool,
      mood: "tired",
      recent: [id(1), id(2)],
      unavailable: none,
      random: first,
    });
    expect([id(3), id(4)]).toContain(item?.id);
  });

  it("ignores moods when none is chosen", () => {
    const item = pickMotivationItem({
      pool,
      mood: null,
      recent: [],
      unavailable: none,
      random: last,
    });
    expect(item?.id).toBe(id(4));
  });
});

describe("parseSuggestion (FR-7.14)", () => {
  it("accepts an attributed quote and trims it", () => {
    expect(
      parseSuggestion({ kind: "quote", body: "  Go on.  ", attribution: " Ada ", videoUrl: "x" }),
    ).toEqual({
      ok: true,
      value: { kind: "quote", body: "Go on.", attribution: "Ada", videoUrl: null },
    });
  });

  it("requires attribution for a quote", () => {
    const result = parseSuggestion({
      kind: "quote",
      body: "Go on.",
      attribution: " ",
      videoUrl: "",
    });
    expect(result).toEqual({ ok: false, errors: { attribution: "attribution" } });
  });

  it("accepts a video and stores the canonical link, with attribution optional", () => {
    expect(
      parseSuggestion({
        kind: "video",
        body: "Funny goat",
        attribution: "",
        videoUrl: `https://youtu.be/${VIDEO}?si=abc`,
      }),
    ).toEqual({
      ok: true,
      value: {
        kind: "video",
        body: "Funny goat",
        attribution: null,
        videoUrl: canonicalVideoUrl(VIDEO),
      },
    });
  });

  it("rejects a video link that is not an approved YouTube video", () => {
    for (const videoUrl of ["https://evil.example/x", "", "https://youtu.be/" + "a".repeat(300)]) {
      expect(
        parseSuggestion({ kind: "video", body: "Funny goat", attribution: "", videoUrl }),
      ).toEqual({ ok: false, errors: { videoUrl: "videoUrl" } });
    }
  });

  it("rejects an unknown kind, an empty body, and over-long text", () => {
    expect(parseSuggestion({ kind: "pep_talk", body: "x", attribution: "", videoUrl: "" })).toEqual(
      {
        ok: false,
        errors: { kind: "kind" },
      },
    );
    expect(parseSuggestion({ kind: 3, body: "x", attribution: "", videoUrl: "" }).ok).toBe(false);
    expect(parseSuggestion({ kind: "quote", body: " ", attribution: "A", videoUrl: "" })).toEqual({
      ok: false,
      errors: { body: "body" },
    });
    const long = parseSuggestion({
      kind: "quote",
      body: "x".repeat(SUGGESTION_BODY_MAX_LENGTH + 1),
      attribution: "a".repeat(SUGGESTION_ATTRIBUTION_MAX_LENGTH + 1),
      videoUrl: "",
    });
    expect(long).toEqual({ ok: false, errors: { body: "body", attribution: "attribution" } });
    expect(
      parseSuggestion({ kind: "quote", body: undefined, attribution: undefined, videoUrl: null }),
    ).toEqual({ ok: false, errors: { body: "body", attribution: "attribution" } });
  });
});
