import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyticsEventName } from "@/domain/analytics-events";
import type { MotivationRow, SuggestionInput } from "@/domain/motivation";
import type { VideoAdapter } from "@/server/adapters";
import {
  readFavorites,
  reportVideo,
  requestMotivation,
  setFavorite,
  submitSuggestion,
  type FlagSource,
  type MotivationDeps,
  type MotivationStore,
} from "./service";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const GOOD = "dQw4w9WgXcQ";
const GONE = "aaaaaaaaaaa";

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

function videoRow(n: number, videoId: string, over: Partial<MotivationRow> = {}): MotivationRow {
  return row(n, {
    kind: "video",
    body: `Video ${n}`,
    video_url: `https://www.youtube.com/watch?v=${videoId}`,
    ...over,
  });
}

/** In-memory store: only approved rows are readable, favorites are per member. */
function memoryStore() {
  const state = {
    approved: [] as MotivationRow[],
    flagged: [] as string[],
    favorites: [] as { user: string; item: string }[],
    flags: [] as { item: string; source: FlagSource; by: string | null }[],
    suggestions: [] as { user: string; value: SuggestionInput }[],
    lines: [] as string[],
    fail: false,
    failFlag: false,
    failLines: false,
  };
  const guard = () => {
    if (state.fail) throw new Error("down");
  };
  const store: MotivationStore = {
    async listApproved() {
      guard();
      return state.approved;
    },
    async getApproved(itemId) {
      guard();
      return state.approved.find((r) => r.id === itemId) ?? null;
    },
    async listFlaggedItemIds() {
      guard();
      return state.flagged;
    },
    async listFavoriteIds(userId) {
      guard();
      return state.favorites.filter((f) => f.user === userId).map((f) => f.item);
    },
    async listFavorites(userId) {
      guard();
      const mine = state.favorites.filter((f) => f.user === userId).map((f) => f.item);
      return state.approved.filter((r) => mine.includes(r.id));
    },
    async addFavorite(userId, itemId) {
      guard();
      if (state.favorites.some((f) => f.user === userId && f.item === itemId)) {
        return { created: false };
      }
      state.favorites.push({ user: userId, item: itemId });
      return { created: true };
    },
    async removeFavorite(userId, itemId) {
      guard();
      state.favorites = state.favorites.filter((f) => !(f.user === userId && f.item === itemId));
    },
    async flagItem(itemId, source, reportedBy) {
      guard();
      if (state.failFlag) throw new Error("flag down");
      state.flags.push({ item: itemId, source, by: reportedBy });
    },
    async createSuggestion(userId, value) {
      guard();
      state.suggestions.push({ user: userId, value });
    },
    async listAstroLines() {
      if (state.failLines) throw new Error("lines down");
      return state.lines;
    },
  };
  return { state, store };
}

function setup() {
  const { state, store } = memoryStore();
  const events: AnalyticsEventName[] = [];
  const gone = new Set([GONE]);
  const isAvailable = vi.fn(async (videoId: string) => !gone.has(videoId));
  const video: VideoAdapter = {
    kind: "video",
    embedUrl: (videoId) => `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`,
    isAvailable,
  };
  const deps: MotivationDeps = {
    store,
    video,
    countEvent: async (name) => {
      events.push(name);
      return true;
    },
    random: () => 0,
  };
  return { state, deps, events, isAvailable };
}

let ctx: ReturnType<typeof setup>;
beforeEach(() => {
  ctx = setup();
});

describe("AC-01 a request with no mood shows one approved item and an Astro introduction", () => {
  it("returns an approved item as a view with an Astro line", async () => {
    ctx.state.approved = [row(1)];
    ctx.state.lines = ["Mountains don't climb themselves."];
    const result = await requestMotivation(ctx.deps, ME, {});
    expect(result).toEqual({
      status: "shown",
      item: {
        id: id(1),
        kind: "pep_talk",
        body: "Item 1",
        attribution: null,
        video: null,
        favorite: false,
      },
      astroLine: "Mountains don't climb themselves.",
    });
  });

  it("never exposes status, author, approver, or mood tags to the browser (SC-003)", async () => {
    ctx.state.approved = [row(1, { mood_tags: ["tired"] })];
    const result = await requestMotivation(ctx.deps, ME, { mood: null });
    expect(result.status).toBe("shown");
    if (result.status === "shown") {
      expect(Object.keys(result.item).sort()).toEqual(
        ["attribution", "body", "favorite", "id", "kind", "video"].sort(),
      );
    }
  });

  it("does not repeat recently shown items", async () => {
    ctx.state.approved = [row(1), row(2), row(3)];
    const result = await requestMotivation(ctx.deps, ME, { recent: [id(1), id(2)] });
    expect(result).toMatchObject({ status: "shown", item: { id: id(3) } });
  });

  it("ignores malformed recent entries instead of failing", async () => {
    ctx.state.approved = [row(1)];
    const result = await requestMotivation(ctx.deps, ME, { recent: ["x", 5, null] });
    expect(result.status).toBe("shown");
  });

  it("says empty when no approved item exists, and counts nothing", async () => {
    expect(await requestMotivation(ctx.deps, ME, {})).toEqual({ status: "empty" });
    expect(ctx.events).toEqual([]);
  });

  it("uses no Astro line when the catalogue has none or cannot be read", async () => {
    ctx.state.approved = [row(1)];
    expect(await requestMotivation(ctx.deps, ME, {})).toMatchObject({ astroLine: null });
    ctx.state.failLines = true;
    expect(await requestMotivation(ctx.deps, ME, {})).toMatchObject({
      status: "shown",
      astroLine: null,
    });
  });

  it("picks the Astro line at random from the catalogue", async () => {
    ctx.state.approved = [row(1)];
    ctx.state.lines = ["one", "two", "three"];
    const high = { ...ctx.deps, random: () => 0.99 };
    expect(await requestMotivation(high, ME, {})).toMatchObject({ astroLine: "three" });
  });

  it("marks an item the member already saved", async () => {
    ctx.state.approved = [row(1)];
    ctx.state.favorites = [{ user: ME.id, item: id(1) }];
    expect(await requestMotivation(ctx.deps, ME, {})).toMatchObject({ item: { favorite: true } });
  });

  it("does not show an item with an open flag", async () => {
    ctx.state.approved = [row(1), row(2)];
    ctx.state.flagged = [id(1)];
    expect(await requestMotivation(ctx.deps, ME, {})).toMatchObject({ item: { id: id(2) } });
  });

  it("fails closed with a friendly status when persistence is down", async () => {
    ctx.state.fail = true;
    expect(await requestMotivation(ctx.deps, ME, {})).toEqual({ status: "unavailable" });
  });
});

describe("AC-02 a mood tailors the selection", () => {
  it("prefers an item tagged with the mood and rejects an unknown mood", async () => {
    ctx.state.approved = [row(1), row(2, { mood_tags: ["sore_muscles"] }), row(3)];
    expect(await requestMotivation(ctx.deps, ME, { mood: "sore_muscles" })).toMatchObject({
      item: { id: id(2) },
    });
    expect(await requestMotivation(ctx.deps, ME, { mood: "furious" })).toEqual({
      status: "invalid",
    });
    expect(await requestMotivation(ctx.deps, ME, { mood: 4 })).toEqual({ status: "invalid" });
  });

  it("skipping the mood picker is one request with no mood", async () => {
    ctx.state.approved = [row(1, { mood_tags: ["tired"] }), row(2)];
    const result = await requestMotivation(ctx.deps, ME, { mood: undefined });
    expect(result.status).toBe("shown");
    expect(ctx.events).toEqual(["motivation_used"]);
  });
});

describe("AC-04 videos carry only the privacy-enhanced address", () => {
  it("returns the nocookie embed address built from the validated id", async () => {
    ctx.state.approved = [videoRow(1, GOOD)];
    const result = await requestMotivation(ctx.deps, ME, {});
    expect(result).toMatchObject({
      item: {
        kind: "video",
        video: { embedUrl: `https://www.youtube-nocookie.com/embed/${GOOD}?autoplay=1&rel=0` },
      },
    });
    expect(JSON.stringify(result)).not.toContain("youtube.com/watch");
  });
});

describe("AC-05 an unavailable video is skipped and flagged", () => {
  it("skips a gone video, flags it as system detected, and shows another item", async () => {
    ctx.state.approved = [videoRow(1, GONE), row(2)];
    const result = await requestMotivation(ctx.deps, ME, {});
    expect(result).toMatchObject({ status: "shown", item: { id: id(2) } });
    expect(ctx.state.flags).toEqual([{ item: id(1), source: "system_detected", by: null }]);
  });

  it("skips and flags an approved video whose stored link is not a YouTube video", async () => {
    ctx.state.approved = [
      row(1, { kind: "video", video_url: "https://evil.example/x" }),
      row(2, { kind: "video", video_url: null }),
      row(3),
    ];
    const result = await requestMotivation(ctx.deps, ME, {});
    expect(result).toMatchObject({ item: { id: id(3) } });
    expect(ctx.isAvailable).not.toHaveBeenCalled();
    expect(ctx.state.flags.map((f) => f.item).sort()).toEqual([id(1), id(2)]);
  });

  it("gives up with empty after a few unusable videos", async () => {
    ctx.state.approved = [1, 2, 3, 4, 5].map((n) => videoRow(n, GONE));
    expect(await requestMotivation(ctx.deps, ME, {})).toEqual({ status: "empty" });
    expect(ctx.state.flags).toHaveLength(4);
    expect(ctx.events).toEqual([]);
  });

  it("still skips the video when the flag cannot be written", async () => {
    ctx.state.approved = [videoRow(1, GONE), row(2)];
    ctx.state.failFlag = true;
    expect(await requestMotivation(ctx.deps, ME, {})).toMatchObject({ item: { id: id(2) } });
  });

  it("lets a member report a video that will not play", async () => {
    ctx.state.approved = [videoRow(1, GOOD), row(2)];
    expect(await reportVideo(ctx.deps, ME, id(1))).toEqual({ status: "reported" });
    expect(ctx.state.flags).toEqual([{ item: id(1), source: "member_report", by: ME.id }]);
  });

  it("rejects a report for an unknown id, a non-video, or an unapproved item", async () => {
    ctx.state.approved = [row(2)];
    expect(await reportVideo(ctx.deps, ME, "nope")).toEqual({ status: "invalid" });
    expect(await reportVideo(ctx.deps, ME, id(9))).toEqual({ status: "not_found" });
    expect(await reportVideo(ctx.deps, ME, id(2))).toEqual({ status: "not_found" });
    expect(ctx.state.flags).toEqual([]);
    ctx.state.fail = true;
    expect(await reportVideo(ctx.deps, ME, id(2))).toEqual({ status: "unavailable" });
  });
});

describe("AC-03 favorites", () => {
  it("saves an approved item for the signed-in member and counts one favorite_saved", async () => {
    ctx.state.approved = [row(1)];
    expect(await setFavorite(ctx.deps, ME, id(1), true)).toEqual({
      status: "saved",
      created: true,
    });
    expect(ctx.state.favorites).toEqual([{ user: ME.id, item: id(1) }]);
    expect(ctx.events).toEqual(["favorite_saved"]);
  });

  it("saving twice keeps one favorite and counts once", async () => {
    ctx.state.approved = [row(1)];
    await setFavorite(ctx.deps, ME, id(1), true);
    expect(await setFavorite(ctx.deps, ME, id(1), true)).toEqual({
      status: "saved",
      created: false,
    });
    expect(ctx.state.favorites).toHaveLength(1);
    expect(ctx.events).toEqual(["favorite_saved"]);
  });

  it("takes a favorite back, only the caller's own", async () => {
    ctx.state.approved = [row(1)];
    ctx.state.favorites = [
      { user: ME.id, item: id(1) },
      { user: "other", item: id(1) },
    ];
    expect(await setFavorite(ctx.deps, ME, id(1), false)).toEqual({ status: "removed" });
    expect(ctx.state.favorites).toEqual([{ user: "other", item: id(1) }]);
    expect(ctx.events).toEqual([]);
  });

  it("will not save an item that is not approved, or a malformed id", async () => {
    ctx.state.approved = [row(1)];
    expect(await setFavorite(ctx.deps, ME, id(2), true)).toEqual({ status: "not_found" });
    expect(await setFavorite(ctx.deps, ME, "x", true)).toEqual({ status: "invalid" });
    expect(await setFavorite(ctx.deps, ME, undefined, false)).toEqual({ status: "invalid" });
    expect(ctx.state.favorites).toEqual([]);
  });

  it("answers unavailable when persistence is down", async () => {
    ctx.state.fail = true;
    expect(await setFavorite(ctx.deps, ME, id(1), true)).toEqual({ status: "unavailable" });
    expect(await setFavorite(ctx.deps, ME, id(1), false)).toEqual({ status: "unavailable" });
  });

  it("lists only the member's own saved items as plain views", async () => {
    ctx.state.approved = [row(1, { mood_tags: ["tired"] }), row(2)];
    ctx.state.favorites = [
      { user: ME.id, item: id(1) },
      { user: "other", item: id(2) },
    ];
    expect(await readFavorites(ctx.deps, ME)).toEqual([
      { id: id(1), kind: "pep_talk", body: "Item 1", attribution: null },
    ]);
  });
});

describe("AC-05 suggestions are held pending", () => {
  it("stores a valid suggestion for the member and approves nothing", async () => {
    const result = await submitSuggestion(ctx.deps, ME, {
      kind: "video",
      body: "Goat on a rock",
      attribution: "",
      videoUrl: `https://youtu.be/${GOOD}`,
    });
    expect(result).toEqual({ status: "saved" });
    expect(ctx.state.suggestions).toEqual([
      {
        user: ME.id,
        value: {
          kind: "video",
          body: "Goat on a rock",
          attribution: null,
          videoUrl: `https://www.youtube.com/watch?v=${GOOD}`,
        },
      },
    ]);
    expect(ctx.state.approved).toEqual([]);
  });

  it("rejects bad input with field errors and stores nothing", async () => {
    const result = await submitSuggestion(ctx.deps, ME, {
      kind: "video",
      body: "x",
      attribution: "",
      videoUrl: "https://evil.example/x",
    });
    expect(result).toEqual({ status: "invalid", errors: { videoUrl: "videoUrl" } });
    expect(ctx.state.suggestions).toEqual([]);
  });

  it("answers unavailable when persistence is down", async () => {
    ctx.state.fail = true;
    expect(
      await submitSuggestion(ctx.deps, ME, {
        kind: "quote",
        body: "Go on.",
        attribution: "Ada",
        videoUrl: "",
      }),
    ).toEqual({ status: "unavailable" });
  });
});

describe("AC-06 only aggregate allowlisted events are counted", () => {
  it("counts motivation_used once per item shown, and mood_picker_used when a mood was picked", async () => {
    ctx.state.approved = [row(1), row(2)];
    await requestMotivation(ctx.deps, ME, { mood: "tired" });
    await requestMotivation(ctx.deps, ME, {});
    expect(ctx.events).toEqual(["motivation_used", "mood_picker_used", "motivation_used"]);
  });

  it("keeps no history: the store never learns which item was shown", async () => {
    ctx.state.approved = [row(1)];
    const spy = vi.spyOn(ctx.deps.store, "addFavorite");
    await requestMotivation(ctx.deps, ME, {});
    expect(spy).not.toHaveBeenCalled();
    expect(ctx.state.favorites).toEqual([]);
    expect(ctx.state.flags).toEqual([]);
  });
});
