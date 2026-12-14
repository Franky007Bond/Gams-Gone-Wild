import { describe, expect, it } from "vitest";
import type { HealthFigures } from "@/domain/health";
import type { SuggestionInput } from "@/domain/motivation";
import type { MotivationAdminRow } from "@/domain/motivation-admin";
import {
  markVideoChecked,
  readGroupHealth,
  readOrganizerHome,
  readSuggestionQueue,
  rejectSuggestion,
  removeVideo,
  saveSuggestion,
  type ContentQueueCounts,
  type OrganizerDeps,
  type OrganizerStore,
} from "./service";

const MEMBER = { id: "11111111-1111-4111-8111-111111111111" };
const BOSS = { id: "22222222-2222-4222-8222-222222222222" };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, over: Partial<MotivationAdminRow> = {}): MotivationAdminRow {
  return {
    id: id(n),
    kind: "quote",
    body: `Quote ${n}`,
    attribution: "Someone",
    video_url: null,
    status: "pending",
    ...over,
  };
}

const FIGURES: HealthFigures = {
  members: 8,
  activeThisWeek: 5,
  sessionsThisWeek: 9,
  minutesThisWeek: 600,
  sessionsTotal: 90,
  minutesTotal: 6000,
  inactive: 2,
};

const COUNTS: ContentQueueCounts = {
  pendingMotivation: 2,
  pendingResources: 1,
  flaggedVideos: 1,
  flaggedLinks: 3,
};

/** In-memory store. Every method records that it was reached, so a refusal can be proven silent. */
function memory(pending: MotivationAdminRow[] = [], flagged: MotivationAdminRow[] = []) {
  const state = {
    reached: [] as string[],
    organizers: [BOSS.id],
    pending,
    flagged,
    figures: FIGURES,
    updates: [] as { id: string; entry: SuggestionInput; by?: string }[],
    rejections: [] as { id: string; by: string }[],
    removed: [] as string[],
    resolved: [] as string[],
    windows: [] as unknown[],
    fail: false,
    exists: true,
  };
  const touch = (name: string) => {
    state.reached.push(name);
    if (state.fail) throw new Error("down");
  };
  const store: OrganizerStore = {
    async isOrganizer(userId) {
      if (state.fail) throw new Error("down");
      return state.organizers.includes(userId);
    },
    async listPendingMotivation() {
      touch("listPending");
      return state.pending;
    },
    async listFlaggedVideos() {
      touch("listFlagged");
      return state.flagged;
    },
    async updateMotivation(itemId, entry, approvedBy) {
      touch("update");
      state.updates.push({ id: itemId, entry, by: approvedBy });
      return state.exists;
    },
    async rejectMotivation(itemId, reviewerId) {
      touch("reject");
      state.rejections.push({ id: itemId, by: reviewerId });
      return state.exists;
    },
    async removeMotivation(itemId) {
      touch("remove");
      state.removed.push(itemId);
      return state.exists;
    },
    async resolveMotivationFlags(itemId) {
      touch("resolve");
      state.resolved.push(itemId);
    },
    async contentQueueCounts() {
      touch("counts");
      return COUNTS;
    },
    async healthFigures(window) {
      touch("health");
      state.windows.push(window);
      return state.figures;
    },
  };
  const deps: OrganizerDeps = { store, now: () => new Date("2026-12-16T10:00:00Z") };
  return { state, deps };
}

const QUOTE_EDIT = {
  approve: false,
  kind: "quote",
  body: "  Keep walking.  ",
  attribution: "A hiker",
  videoUrl: "",
};
const VIDEO_EDIT = {
  approve: true,
  kind: "video",
  body: "Stairs workout",
  attribution: "",
  videoUrl: "https://youtu.be/dQw4w9WgXcQ",
};

describe("REQ-016 Organizer home and queue (FR-10.1, FR-10.3)", () => {
  it("AC-01 an Organizer reads the pending suggestions and the reported videos", async () => {
    const video = row(2, {
      kind: "video",
      video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    const { deps } = memory([row(1)], [{ ...video, status: "approved" }]);
    const result = await readSuggestionQueue(deps, BOSS);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.view.pending.map((item) => [item.id, item.flagged])).toEqual([[id(1), false]]);
    expect(result.view.flagged.map((item) => [item.id, item.flagged, item.status])).toEqual([
      [id(2), true, "approved"],
    ]);
  });

  it("AC-02 a Member reading the queue is denied and nothing is read", async () => {
    const { deps, state } = memory([row(1)]);
    expect(await readSuggestionQueue(deps, MEMBER)).toEqual({ status: "forbidden" });
    expect(state.reached).toEqual([]);
  });

  it("the queue fails closed when the store is down", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await readSuggestionQueue(deps, BOSS)).toEqual({ status: "unavailable" });
  });

  it("an Organizer reads the counts on the Organizer home", async () => {
    const { deps } = memory();
    expect(await readOrganizerHome(deps, BOSS)).toEqual({ status: "ok", view: COUNTS });
  });

  it("AC-02 a Member reading the Organizer home is denied and no count is read", async () => {
    const { deps, state } = memory();
    expect(await readOrganizerHome(deps, MEMBER)).toEqual({ status: "forbidden" });
    expect(state.reached).toEqual([]);
  });

  it("the Organizer home fails closed when the store is down", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await readOrganizerHome(deps, BOSS)).toEqual({ status: "unavailable" });
  });
});

describe("REQ-016 approving, editing, and rejecting (FR-10.2, SC-016)", () => {
  it("AC-01 approving a suggestion publishes the edited text, attributed to the Organizer as reviewer", async () => {
    const { deps, state } = memory();
    const result = await saveSuggestion(deps, BOSS, { id: id(5), ...VIDEO_EDIT });
    expect(result).toEqual({ status: "saved" });
    expect(state.updates).toEqual([
      {
        id: id(5),
        entry: {
          kind: "video",
          body: "Stairs workout",
          attribution: null,
          videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        },
        by: BOSS.id,
      },
    ]);
  });

  it("AC-01 an edit without approval changes the text and sets no reviewer", async () => {
    const { deps, state } = memory();
    expect(await saveSuggestion(deps, BOSS, { id: id(5), ...QUOTE_EDIT })).toEqual({
      status: "saved",
    });
    expect(state.updates).toEqual([
      {
        id: id(5),
        entry: { kind: "quote", body: "Keep walking.", attribution: "A hiker", videoUrl: null },
        by: undefined,
      },
    ]);
  });

  it("AC-01 an invalid edit is refused with field errors and nothing is stored", async () => {
    const { deps, state } = memory();
    const result = await saveSuggestion(deps, BOSS, {
      id: id(5),
      ...VIDEO_EDIT,
      videoUrl: "https://evil.example/watch?v=dQw4w9WgXcQ",
    });
    expect(result).toEqual({ status: "invalid", errors: { videoUrl: "videoUrl" } });
    expect(state.updates).toEqual([]);
  });

  it("an edit of an item that has already changed says it was not found", async () => {
    const { deps, state } = memory();
    state.exists = false;
    expect(await saveSuggestion(deps, BOSS, { id: id(5), ...QUOTE_EDIT })).toEqual({
      status: "not_found",
    });
  });

  it("an edit with a malformed id is not found and reaches no store method", async () => {
    const { deps, state } = memory();
    expect(await saveSuggestion(deps, BOSS, { id: "not-an-id", ...QUOTE_EDIT })).toEqual({
      status: "not_found",
    });
    expect(state.reached).toEqual([]);
  });

  it("AC-01 rejecting records the Organizer as reviewer", async () => {
    const { deps, state } = memory();
    expect(await rejectSuggestion(deps, BOSS, id(7))).toEqual({ status: "saved" });
    expect(state.rejections).toEqual([{ id: id(7), by: BOSS.id }]);
  });

  it("rejecting something that is no longer pending says it was not found", async () => {
    const { deps, state } = memory();
    state.exists = false;
    expect(await rejectSuggestion(deps, BOSS, id(7))).toEqual({ status: "not_found" });
    expect(await rejectSuggestion(deps, BOSS, 42)).toEqual({ status: "not_found" });
  });
});

describe("REQ-016 reported videos (FR-10.3)", () => {
  it("an Organizer removes a reported video", async () => {
    const { deps, state } = memory();
    expect(await removeVideo(deps, BOSS, id(3))).toEqual({ status: "saved" });
    expect(state.removed).toEqual([id(3)]);
  });

  it("removing something that is already gone, or has a bad id, says it was not found", async () => {
    const { deps, state } = memory();
    state.exists = false;
    expect(await removeVideo(deps, BOSS, id(3))).toEqual({ status: "not_found" });
    expect(await removeVideo(deps, BOSS, "x")).toEqual({ status: "not_found" });
  });

  it("an Organizer who checked a video clears its reports", async () => {
    const { deps, state } = memory();
    expect(await markVideoChecked(deps, BOSS, id(3))).toEqual({ status: "saved" });
    expect(state.resolved).toEqual([id(3)]);
    expect(await markVideoChecked(deps, BOSS, "x")).toEqual({ status: "not_found" });
  });
});

describe("REQ-016 wrong-role and failure behavior (SC-001, SC-016)", () => {
  it("AC-02 a Member who calls any Organizer change directly is denied and nothing changes", async () => {
    const { deps, state } = memory([row(1)]);
    const results = [
      await saveSuggestion(deps, MEMBER, { id: id(1), ...VIDEO_EDIT }),
      await saveSuggestion(deps, MEMBER, { id: id(1), ...QUOTE_EDIT }),
      await rejectSuggestion(deps, MEMBER, id(1)),
      await removeVideo(deps, MEMBER, id(1)),
      await markVideoChecked(deps, MEMBER, id(1)),
    ];
    expect(results).toEqual(Array(5).fill({ status: "forbidden" }));
    expect(state.reached).toEqual([]);
  });

  it("AC-02 a Member who sends invalid fields still learns nothing about what is valid", async () => {
    const { deps } = memory();
    const result = await saveSuggestion(deps, MEMBER, {
      id: id(1),
      approve: true,
      kind: "nonsense",
      body: "",
      attribution: "",
      videoUrl: "",
    });
    expect(result).toEqual({ status: "forbidden" });
  });

  it("a store failure becomes a safe 'unavailable' for every change", async () => {
    const { deps, state } = memory();
    state.fail = true;
    const results = [
      await saveSuggestion(deps, BOSS, { id: id(1), ...QUOTE_EDIT }),
      await rejectSuggestion(deps, BOSS, id(1)),
      await removeVideo(deps, BOSS, id(1)),
      await markVideoChecked(deps, BOSS, id(1)),
    ];
    expect(results).toEqual(Array(4).fill({ status: "unavailable" }));
  });
});

describe("REQ-016 group health (FR-10.6, FR-10.7, FR-13.3, FR-13.7, SC-019)", () => {
  it("AC-04 an Organizer gets whole-group figures and the combined content counts", async () => {
    const { deps, state } = memory();
    state.figures = { ...FIGURES, inactive: 4 };
    const result = await readGroupHealth(deps, BOSS);
    expect(result).toEqual({
      status: "ok",
      view: {
        members: 8,
        activeThisWeek: 5,
        sessionsThisWeek: 9,
        hoursThisWeek: 10,
        sessionsTotal: 90,
        hoursTotal: 100,
        inactive: { kind: "count", count: 4 },
        pendingContent: 3,
        flaggedContent: 4,
      },
    });
  });

  it("AC-04 the window is built from the server's own date (Wednesday 16 December 2026)", async () => {
    const { deps, state } = memory();
    await readGroupHealth(deps, BOSS);
    expect(state.windows).toEqual([
      { weekStart: "2026-12-14", weekEnd: "2026-12-20", inactiveSince: "2026-12-03" },
    ]);
  });

  it.each([0, 1, 2])(
    "AC-04 SC-019 with %i inactive members the response holds only 'fewer than 3'",
    async (inactive) => {
      const { deps, state } = memory();
      state.figures = { ...FIGURES, inactive };
      const result = await readGroupHealth(deps, BOSS);
      expect(result.status).toBe("ok");
      if (result.status !== "ok") return;
      expect(result.view.inactive).toEqual({ kind: "fewer_than_3" });
      const text = JSON.stringify(result);
      expect(text).not.toContain(`"inactive":${inactive}`);
      expect(text).not.toContain("inactiveCount");
    },
  );

  it("AC-04 the response names no member", async () => {
    const { deps } = memory();
    const text = JSON.stringify(await readGroupHealth(deps, BOSS));
    expect(text).not.toMatch(/name|userId|user_id|email/i);
  });

  it("AC-02 a Member is denied the group health view and no figure is read", async () => {
    const { deps, state } = memory();
    expect(await readGroupHealth(deps, MEMBER)).toEqual({ status: "forbidden" });
    expect(state.reached).toEqual([]);
  });

  it("group health fails closed when the figures cannot be read", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await readGroupHealth(deps, BOSS)).toEqual({ status: "unavailable" });
  });
});
