import { describe, expect, it, vi } from "vitest";
import type { ResourceAdminRow, ResourceEntry, ResourceSuggestionInput } from "@/domain/resources";
import {
  addResource,
  markResourceChecked,
  readResourceAdmin,
  readResourceLibrary,
  rejectResource,
  removeResource,
  reportResource,
  saveResource,
  submitResourceSuggestion,
  type ResourceAdminStore,
  type ResourceDeps,
  type ResourceFlagSource,
  type ResourceStore,
} from "./service";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const BOSS = { id: "22222222-2222-4222-8222-222222222222" };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, over: Partial<ResourceAdminRow> = {}): ResourceAdminRow {
  return {
    id: id(n),
    category: "gear",
    title: `Resource ${n}`,
    description: `About resource ${n}`,
    url: `https://example.com/r${n}`,
    status: "approved",
    suggestion_note: null,
    ...over,
  };
}

const ENTRY = {
  category: "endurance",
  title: "Pacing",
  description: "How to pace a long day",
  url: "https://example.com/pacing#top",
};

/** In-memory stores: members read approved rows only, Organizers read and change all of them. */
function memory(rows: ResourceAdminRow[] = []) {
  const state = {
    rows,
    organizers: [BOSS.id],
    flags: [] as { resource: string; source: ResourceFlagSource; by: string | null }[],
    resolved: [] as string[],
    suggestions: [] as { user: string; value: ResourceSuggestionInput }[],
    created: [] as { entry: ResourceEntry; by: string }[],
    approvals: [] as { id: string; by: string }[],
    rejections: [] as { id: string; by: string }[],
    fail: false,
  };
  const guard = () => {
    if (state.fail) throw new Error("down");
  };
  const open = (resource: string) =>
    state.flags.some((f) => f.resource === resource && !state.resolved.includes(resource));

  const store: ResourceStore = {
    async isOrganizer(userId) {
      guard();
      return state.organizers.includes(userId);
    },
    async listApproved() {
      guard();
      return state.rows
        .filter((r) => r.status === "approved")
        .map(({ id: rid, category, title, description, url }) => ({
          id: rid,
          category,
          title,
          description,
          url,
        }));
    },
    async getApproved(resourceId) {
      guard();
      const found = state.rows.find((r) => r.id === resourceId && r.status === "approved");
      return found
        ? {
            id: found.id,
            category: found.category,
            title: found.title,
            description: found.description,
            url: found.url,
          }
        : null;
    },
    async createSuggestion(userId, value) {
      guard();
      state.suggestions.push({ user: userId, value });
      state.rows.push({
        id: id(900 + state.suggestions.length),
        category: value.category,
        title: value.title,
        description: "",
        url: value.url,
        status: "pending",
        suggestion_note: value.note,
      });
    },
    async flagResource(resourceId, source, reportedBy) {
      guard();
      if (open(resourceId)) return;
      state.flags.push({ resource: resourceId, source, by: reportedBy });
    },
  };

  const admin: ResourceAdminStore = {
    async listAll() {
      guard();
      return state.rows;
    },
    async listFlaggedIds() {
      guard();
      return state.flags.filter((f) => open(f.resource)).map((f) => f.resource);
    },
    async create(entry, by) {
      guard();
      state.created.push({ entry, by });
      state.rows.push({
        ...entry,
        id: id(800 + state.created.length),
        status: "approved",
        suggestion_note: null,
      });
    },
    async update(rowId, entry, approvedBy) {
      guard();
      const found = state.rows.find((r) => r.id === rowId);
      if (!found || found.status !== (approvedBy ? "pending" : "approved")) return false;
      Object.assign(found, entry);
      if (approvedBy) {
        found.status = "approved";
        state.approvals.push({ id: rowId, by: approvedBy });
      }
      return true;
    },
    async reject(rowId, by) {
      guard();
      const found = state.rows.find((r) => r.id === rowId && r.status === "pending");
      if (!found) return false;
      state.rows.splice(state.rows.indexOf(found), 1);
      state.rejections.push({ id: rowId, by });
      return true;
    },
    async remove(rowId) {
      guard();
      const index = state.rows.findIndex((r) => r.id === rowId);
      if (index < 0) return false;
      state.rows.splice(index, 1);
      return true;
    },
    async resolveFlags(resourceId) {
      guard();
      state.resolved.push(resourceId);
    },
  };

  const deps: ResourceDeps = { store, admin };
  return { state, store, admin, deps };
}

const library = async (deps: ResourceDeps, input: { query?: unknown; category?: unknown } = {}) => {
  const result = await readResourceLibrary(deps, ME, input);
  if (result.status !== "ok") throw new Error(`expected ok, got ${result.status}`);
  return result;
};

describe("readResourceLibrary", () => {
  const rows = () => [
    row(1, { category: "gear", title: "Boots guide", description: "Choosing boots" }),
    row(2, { category: "endurance", title: "Long days", description: "Pacing for boots" }),
    row(3, { category: "gear", title: "Pending thing", status: "pending" }),
    row(4, { category: "gear", title: "Poles", description: "Trekking poles" }),
  ];

  it("AC-01 lists approved resources with title, description, category, and link", async () => {
    const { deps } = memory(rows());
    const { resources } = await library(deps);
    expect(resources.map((r) => r.id)).toEqual([id(1), id(2), id(4)]);
    expect(resources[0]).toEqual({
      id: id(1),
      category: "gear",
      title: "Boots guide",
      description: "Choosing boots",
      url: "https://example.com/r1",
    });
  });

  it("AC-02 returns only the approved resources that match the search and category", async () => {
    const { deps } = memory(rows());
    expect((await library(deps, { query: "boots" })).resources.map((r) => r.id)).toEqual([
      id(1),
      id(2),
    ]);
    expect((await library(deps, { query: "boots", category: "gear" })).resources).toHaveLength(1);
    expect((await library(deps, { category: "gear" })).resources.map((r) => r.id)).toEqual([
      id(1),
      id(4),
    ]);
    expect((await library(deps, { query: "pending" })).resources).toEqual([]);
  });

  it("AC-03 a pending suggestion is absent from live content", async () => {
    const { deps } = memory(rows());
    const { resources } = await library(deps);
    expect(resources.some((r) => r.title === "Pending thing")).toBe(false);
  });

  it("AC-05 leaves out a stored resource whose address is unsafe", async () => {
    const { deps } = memory([
      row(1, { url: "javascript:alert(1)" }),
      row(2, { url: "https://169.254.169.254/latest" }),
      row(3),
    ]);
    expect((await library(deps)).resources.map((r) => r.id)).toEqual([id(3)]);
  });

  it("tells the screen whether to offer the Organizer link, from the verified session", async () => {
    const { deps } = memory(rows());
    expect((await library(deps)).canManage).toBe(false);
    expect((await readResourceLibrary(deps, BOSS, {})).status).toBe("ok");
    expect(await readResourceLibrary(deps, BOSS, {})).toMatchObject({ canManage: true });
  });

  it("refuses a malformed search without reading anything", async () => {
    const { deps, store } = memory(rows());
    const spy = vi.spyOn(store, "listApproved");
    for (const input of [{ query: 5 }, { query: "x".repeat(101) }, { category: "nope" }]) {
      expect(await readResourceLibrary(deps, ME, input)).toEqual({ status: "invalid" });
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("fails closed with a friendly state when persistence is down", async () => {
    const { deps, state } = memory(rows());
    state.fail = true;
    expect(await readResourceLibrary(deps, ME, {})).toEqual({ status: "unavailable" });
  });
});

describe("submitResourceSuggestion", () => {
  const raw = {
    category: "gear",
    title: "Poles guide",
    url: "https://example.com/poles#x",
    note: "Helpful",
  };

  it("AC-03 stores the suggestion as pending for the member and keeps it out of the library", async () => {
    const { deps, state } = memory([row(1)]);
    expect(await submitResourceSuggestion(deps, ME, raw)).toEqual({ status: "saved" });
    expect(state.suggestions).toEqual([
      {
        user: ME.id,
        value: {
          category: "gear",
          title: "Poles guide",
          url: "https://example.com/poles",
          note: "Helpful",
        },
      },
    ]);
    expect((await library(deps)).resources.map((r) => r.id)).toEqual([id(1)]);
    // The Organizer queue sees it, with the member's note.
    const admin = await readResourceAdmin(deps, BOSS);
    expect(admin).toMatchObject({
      status: "ok",
      overview: { pending: [{ title: "Poles guide", note: "Helpful", status: "pending" }] },
    });
  });

  it("AC-05 refuses an unsafe address and stores nothing", async () => {
    const { deps, state } = memory();
    for (const url of ["javascript:alert(1)", "http://example.com/", "https://127.0.0.1/", ""]) {
      expect(await submitResourceSuggestion(deps, ME, { ...raw, url })).toMatchObject({
        status: "invalid",
        errors: { url: "url" },
      });
    }
    expect(state.suggestions).toEqual([]);
  });

  it("reports every invalid field and stores nothing", async () => {
    const { deps, state } = memory();
    expect(
      await submitResourceSuggestion(deps, ME, { category: "x", title: "", url: "", note: 1 }),
    ).toMatchObject({ status: "invalid", errors: { category: "category", title: "title" } });
    expect(state.suggestions).toEqual([]);
  });

  it("answers unavailable when persistence is down", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await submitResourceSuggestion(deps, ME, raw)).toEqual({ status: "unavailable" });
  });
});

describe("reportResource", () => {
  it("AC-04 flags the resource for Organizers, and the resource stays in the library", async () => {
    const { deps, state } = memory([row(1)]);
    expect(await reportResource(deps, ME, id(1))).toEqual({ status: "reported" });
    expect(state.flags).toEqual([{ resource: id(1), source: "member_report", by: ME.id }]);
    expect((await library(deps)).resources.map((r) => r.id)).toEqual([id(1)]);
    const admin = await readResourceAdmin(deps, BOSS);
    expect(admin).toMatchObject({
      status: "ok",
      overview: { flagged: [{ id: id(1), flagged: true }], approved: [] },
    });
  });

  it("raises one open flag however often it is reported", async () => {
    const { deps, state } = memory([row(1)]);
    await reportResource(deps, ME, id(1));
    await reportResource(deps, BOSS, id(1));
    expect(state.flags).toHaveLength(1);
  });

  it("does not flag a resource that is not live, or does not exist", async () => {
    const { deps, state } = memory([row(1, { status: "pending" })]);
    expect(await reportResource(deps, ME, id(1))).toEqual({ status: "not_found" });
    expect(await reportResource(deps, ME, id(2))).toEqual({ status: "not_found" });
    expect(state.flags).toEqual([]);
  });

  it("refuses an id that is not an id without reading anything", async () => {
    const { deps, store } = memory([row(1)]);
    const spy = vi.spyOn(store, "getApproved");
    for (const value of ["x", "' or 1=1 --", null, 7, undefined]) {
      expect(await reportResource(deps, ME, value)).toEqual({ status: "invalid" });
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers unavailable when persistence is down", async () => {
    const { deps, state } = memory([row(1)]);
    state.fail = true;
    expect(await reportResource(deps, ME, id(1))).toEqual({ status: "unavailable" });
  });
});

describe("readResourceAdmin", () => {
  it("AC-04 gives an Organizer suggestions, reported links, and the live library", async () => {
    const { deps, state } = memory([
      row(1, { status: "pending", suggestion_note: "Nice" }),
      row(2),
      row(3),
      row(4, { status: "pending" }),
    ]);
    await reportResource(deps, ME, id(3));
    // A flag on a pending row (not possible through the app) never counts as a reported link.
    state.flags.push({ resource: id(4), source: "system_detected", by: null });
    const result = await readResourceAdmin(deps, BOSS);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.overview.pending.map((r) => [r.id, r.flagged])).toEqual([
      [id(1), false],
      [id(4), false],
    ]);
    expect(result.overview.flagged.map((r) => r.id)).toEqual([id(3)]);
    expect(result.overview.approved.map((r) => r.id)).toEqual([id(2)]);
  });

  it("SC-003 carries no author and no reporter", async () => {
    const { deps } = memory([row(1, { status: "pending" })]);
    await reportResource(deps, ME, id(1));
    const result = await readResourceAdmin(deps, BOSS);
    expect(JSON.stringify(result)).not.toContain(ME.id);
  });

  it("denies a Member and reads nothing", async () => {
    const { deps, admin } = memory([row(1)]);
    const spy = vi.spyOn(admin, "listAll");
    expect(await readResourceAdmin(deps, ME)).toEqual({ status: "forbidden" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers unavailable when persistence is down", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await readResourceAdmin(deps, BOSS)).toEqual({ status: "unavailable" });
  });
});

describe("Organizer changes", () => {
  it("FR-8.7 adds a resource that goes live at once, reviewed by the Organizer", async () => {
    const { deps, state } = memory();
    expect(await addResource(deps, BOSS, ENTRY)).toEqual({ status: "saved" });
    expect(state.created).toEqual([
      {
        entry: {
          category: "endurance",
          title: "Pacing",
          description: "How to pace a long day",
          url: "https://example.com/pacing",
        },
        by: BOSS.id,
      },
    ]);
    expect((await library(deps)).resources.map((r) => r.title)).toEqual(["Pacing"]);
  });

  it("FR-8.7 refuses an invalid or unsafe entry and changes nothing", async () => {
    const { deps, state } = memory();
    expect(await addResource(deps, BOSS, { ...ENTRY, url: "https://localhost/" })).toMatchObject({
      status: "invalid",
      errors: { url: "url" },
    });
    expect(await addResource(deps, BOSS, { ...ENTRY, description: "" })).toMatchObject({
      status: "invalid",
      errors: { description: "description" },
    });
    expect(state.created).toEqual([]);
  });

  it("FR-10.2 approves a pending suggestion after the Organizer edits it", async () => {
    const { deps, state } = memory([row(1, { status: "pending", description: "" })]);
    expect(
      await saveResource(deps, BOSS, { ...ENTRY, id: id(1), approve: true, title: "Edited" }),
    ).toEqual({ status: "saved" });
    expect(state.approvals).toEqual([{ id: id(1), by: BOSS.id }]);
    expect((await library(deps)).resources).toMatchObject([
      { id: id(1), title: "Edited", url: "https://example.com/pacing" },
    ]);
  });

  it("FR-8.7 edits a live resource without changing who approved it", async () => {
    const { deps, state } = memory([row(1)]);
    expect(await saveResource(deps, BOSS, { ...ENTRY, id: id(1), approve: false })).toEqual({
      status: "saved",
    });
    expect(state.approvals).toEqual([]);
    expect((await library(deps)).resources[0]?.title).toBe("Pacing");
  });

  it("does not approve a resource twice, or edit a pending one without approving it", async () => {
    const { deps } = memory([row(1), row(2, { status: "pending" })]);
    expect(await saveResource(deps, BOSS, { ...ENTRY, id: id(1), approve: true })).toEqual({
      status: "not_found",
    });
    expect(await saveResource(deps, BOSS, { ...ENTRY, id: id(2), approve: false })).toEqual({
      status: "not_found",
    });
  });

  it("answers not_found for an unknown or malformed id and invalid for bad fields", async () => {
    const { deps } = memory([row(1)]);
    expect(await saveResource(deps, BOSS, { ...ENTRY, id: id(9), approve: false })).toEqual({
      status: "not_found",
    });
    expect(await saveResource(deps, BOSS, { ...ENTRY, id: "nope", approve: false })).toEqual({
      status: "not_found",
    });
    expect(
      await saveResource(deps, BOSS, { ...ENTRY, id: id(1), approve: false, url: "ftp://x.com/" }),
    ).toMatchObject({ status: "invalid", errors: { url: "url" } });
  });

  it("FR-10.2 rejects a pending suggestion: it never goes live", async () => {
    const { deps, state } = memory([row(1, { status: "pending" }), row(2)]);
    expect(await rejectResource(deps, BOSS, id(1))).toEqual({ status: "saved" });
    expect(state.rejections).toEqual([{ id: id(1), by: BOSS.id }]);
    expect((await library(deps)).resources.map((r) => r.id)).toEqual([id(2)]);
    // A live resource cannot be rejected, and an unknown or malformed id is not found.
    expect(await rejectResource(deps, BOSS, id(2))).toEqual({ status: "not_found" });
    expect(await rejectResource(deps, BOSS, id(7))).toEqual({ status: "not_found" });
    expect(await rejectResource(deps, BOSS, "nope")).toEqual({ status: "not_found" });
  });

  it("FR-8.7 removes a resource from the library", async () => {
    const { deps } = memory([row(1), row(2)]);
    expect(await removeResource(deps, BOSS, id(1))).toEqual({ status: "saved" });
    expect((await library(deps)).resources.map((r) => r.id)).toEqual([id(2)]);
    expect(await removeResource(deps, BOSS, id(1))).toEqual({ status: "not_found" });
    expect(await removeResource(deps, BOSS, "nope")).toEqual({ status: "not_found" });
  });

  it("AC-04 FR-8.7 clearing a flag after checking the link moves it out of the flagged list", async () => {
    const { deps, state } = memory([row(1)]);
    await reportResource(deps, ME, id(1));
    expect(await markResourceChecked(deps, BOSS, id(1))).toEqual({ status: "saved" });
    expect(state.resolved).toEqual([id(1)]);
    expect(await readResourceAdmin(deps, BOSS)).toMatchObject({
      overview: { flagged: [], approved: [{ id: id(1), flagged: false }] },
    });
    expect(await markResourceChecked(deps, BOSS, "nope")).toEqual({ status: "not_found" });
  });

  it("answers unavailable when persistence is down", async () => {
    const { deps, state } = memory([row(1)]);
    state.fail = true;
    expect(await addResource(deps, BOSS, ENTRY)).toEqual({ status: "unavailable" });
    state.fail = false;
    vi.spyOn(deps.admin, "remove").mockRejectedValueOnce(new Error("down"));
    expect(await removeResource(deps, BOSS, id(1))).toEqual({ status: "unavailable" });
  });
});

describe("authorization: a Member cannot reach any Organizer control", () => {
  const calls: [string, (deps: ResourceDeps) => Promise<{ status: string }>][] = [
    ["add", (deps) => addResource(deps, ME, ENTRY)],
    ["save", (deps) => saveResource(deps, ME, { ...ENTRY, id: id(1), approve: false })],
    ["approve", (deps) => saveResource(deps, ME, { ...ENTRY, id: id(2), approve: true })],
    ["reject", (deps) => rejectResource(deps, ME, id(2))],
    ["remove", (deps) => removeResource(deps, ME, id(1))],
    ["check", (deps) => markResourceChecked(deps, ME, id(1))],
  ];

  it.each(calls)(
    "AC-03 %s is denied at the server boundary and changes nothing",
    async (_n, call) => {
      const { deps, state } = memory([row(1), row(2, { status: "pending" })]);
      await reportResource(deps, ME, id(1));
      const before = JSON.stringify(state.rows);
      expect(await call(deps)).toEqual({ status: "forbidden" });
      expect(JSON.stringify(state.rows)).toBe(before);
      expect(state.created).toEqual([]);
      expect(state.approvals).toEqual([]);
      expect(state.rejections).toEqual([]);
      expect(state.resolved).toEqual([]);
    },
  );

  it("a Member's own suggestion cannot approve itself", async () => {
    const { deps, state } = memory();
    await submitResourceSuggestion(deps, ME, {
      category: "gear",
      title: "Mine",
      url: "https://example.com/mine",
      note: null,
    });
    const pending = state.rows[0];
    expect(pending?.status).toBe("pending");
    expect(await saveResource(deps, ME, { ...ENTRY, id: pending?.id, approve: true })).toEqual({
      status: "forbidden",
    });
    expect((await library(deps)).resources).toEqual([]);
  });

  it("a Member cannot become an Organizer by passing a role in the input", async () => {
    const { deps } = memory([row(1)]);
    const sneaky = { ...ENTRY, id: id(1), approve: false, role: "organizer", isOrganizer: true };
    expect(await saveResource(deps, ME, sneaky)).toEqual({ status: "forbidden" });
  });
});
