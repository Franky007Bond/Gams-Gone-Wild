import { describe, expect, it, vi } from "vitest";
import type { AstroLineEntry, AstroLineRow } from "@/domain/astro-lines";
import {
  addAstroLine,
  readAstroAdmin,
  readAstroCatalogue,
  removeAstroLine,
  saveAstroLine,
  type AstroAdminStore,
  type AstroDeps,
  type AstroStore,
} from "./service";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const BOSS = { id: "22222222-2222-4222-8222-222222222222" };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, over: Partial<AstroLineRow> = {}): AstroLineRow {
  return { id: id(n), situation: "logging", body: `Line ${n}`, pose: null, active: true, ...over };
}

const FORM = { situation: "badge", body: "Shiny!", pose: "celebrate", active: "on" };

/** In-memory stores: members read live rows only, Organizers read and change all of them. */
function memory(rows: AstroLineRow[] = []) {
  const state = { rows, organizers: [BOSS.id], writes: 0 };
  const store: AstroStore = {
    isOrganizer: async (userId) => state.organizers.includes(userId),
    listLive: async () => state.rows.filter((r) => r.active),
  };
  const admin: AstroAdminStore = {
    listAll: async () => state.rows,
    create: async (entry: AstroLineEntry) => {
      state.writes++;
      state.rows.push({ id: id(100 + state.rows.length), ...entry });
    },
    update: async (rowId, entry) => {
      state.writes++;
      const found = state.rows.find((r) => r.id === rowId);
      if (!found) return false;
      Object.assign(found, entry);
      return true;
    },
    remove: async (rowId) => {
      state.writes++;
      const at = state.rows.findIndex((r) => r.id === rowId);
      if (at < 0) return false;
      state.rows.splice(at, 1);
      return true;
    },
  };
  return { state, deps: { store, admin } satisfies AstroDeps };
}

describe("REQ-017 AC-04 the runtime catalogue is read from storage", () => {
  it("AC-04 returns the live lines as views, with no inactive line and no extra column", async () => {
    const { deps } = memory([
      row(1, { situation: "home", pose: "wave" }),
      row(2, { active: false }),
      { ...row(3), seed_key: "x", created_at: "2026-12-12" } as AstroLineRow,
    ]);
    const lines = await readAstroCatalogue(deps);
    expect(lines).toEqual([
      { id: id(1), situation: "home", body: "Line 1", pose: "wave" },
      { id: id(3), situation: "logging", body: "Line 3", pose: null },
    ]);
    expect(JSON.stringify(lines)).not.toContain("seed_key");
  });

  it("AC-04 an edit is visible to the next read, without any code change", async () => {
    const { deps } = memory([row(1)]);
    expect(await saveAstroLine(deps, BOSS, { id: id(1), ...FORM })).toEqual({ status: "saved" });
    expect(await readAstroCatalogue(deps)).toEqual([
      { id: id(1), situation: "badge", body: "Shiny!", pose: "celebrate" },
    ]);
    expect(await addAstroLine(deps, BOSS, { ...FORM, body: "Another" })).toEqual({
      status: "saved",
    });
    expect((await readAstroCatalogue(deps)).map((l) => l.body)).toEqual(["Shiny!", "Another"]);
    expect(await saveAstroLine(deps, BOSS, { id: id(1), ...FORM, active: undefined })).toEqual({
      status: "saved",
    });
    expect((await readAstroCatalogue(deps)).map((l) => l.body)).toEqual(["Another"]);
  });

  it("AC-04 returns no lines, not an error, when persistence is down", async () => {
    const { deps } = memory();
    deps.store.listLive = vi.fn().mockRejectedValue(new Error("db down"));
    expect(await readAstroCatalogue(deps)).toEqual([]);
  });
});

describe("REQ-017 SC-016 only an Organizer changes Astro lines", () => {
  it("a Member's add, save, and removal are refused and change nothing", async () => {
    const { deps, state } = memory([row(1)]);
    expect(await addAstroLine(deps, ME, FORM)).toEqual({ status: "forbidden" });
    expect(await saveAstroLine(deps, ME, { id: id(1), ...FORM })).toEqual({ status: "forbidden" });
    expect(await removeAstroLine(deps, ME, id(1))).toEqual({ status: "forbidden" });
    expect(await readAstroAdmin(deps, ME)).toEqual({ status: "forbidden" });
    expect(state.writes).toBe(0);
    expect(state.rows).toEqual([row(1)]);
  });

  it("the role is read from storage for the session member, never from the form", async () => {
    const { deps, state } = memory();
    const ask = vi.spyOn(deps.store, "isOrganizer");
    await addAstroLine(deps, ME, { ...FORM, role: "organizer", userId: BOSS.id } as never);
    expect(ask).toHaveBeenCalledWith(ME.id);
    expect(state.writes).toBe(0);
  });

  it("fails closed when the role cannot be checked", async () => {
    const { deps, state } = memory([row(1)]);
    deps.store.isOrganizer = vi.fn().mockRejectedValue(new Error("db down"));
    expect(await addAstroLine(deps, BOSS, FORM)).toEqual({ status: "unavailable" });
    expect(await saveAstroLine(deps, BOSS, { id: id(1), ...FORM })).toEqual({
      status: "unavailable",
    });
    expect(await removeAstroLine(deps, BOSS, id(1))).toEqual({ status: "unavailable" });
    expect(await readAstroAdmin(deps, BOSS)).toEqual({ status: "unavailable" });
    expect(state.writes).toBe(0);
  });

  it("an Organizer sees every line with the coverage, live or not", async () => {
    const { deps } = memory([row(1), row(2, { active: false }), row(3, { situation: "home" })]);
    const result = await readAstroAdmin(deps, BOSS);
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.overview.lines.map((l) => [l.id, l.active])).toEqual([
      [id(1), true],
      [id(2), false],
      [id(3), true],
    ]);
    expect(result.overview.coverage.find((c) => c.situation === "logging")).toEqual({
      situation: "logging",
      live: 1,
      minimum: 10,
    });
  });

  it("an Organizer read says unavailable when the lines cannot be read", async () => {
    const { deps } = memory();
    deps.admin.listAll = vi.fn().mockRejectedValue(new Error("db down"));
    expect(await readAstroAdmin(deps, BOSS)).toEqual({ status: "unavailable" });
  });
});

describe("REQ-017 AC-04 Organizer input is validated before anything is written", () => {
  it("rejects an invalid form with the field errors and no write", async () => {
    const { deps, state } = memory([row(1)]);
    const bad = { situation: "nope", body: "", pose: "zzz", active: "on" };
    const expected = {
      status: "invalid",
      errors: { situation: "invalid", body: "invalid", pose: "invalid" },
    };
    expect(await addAstroLine(deps, BOSS, bad)).toEqual(expected);
    expect(await saveAstroLine(deps, BOSS, { id: id(1), ...bad })).toEqual(expected);
    expect(state.writes).toBe(0);
  });

  it("says not found for a malformed or unknown id, without a write for a malformed one", async () => {
    const { deps, state } = memory([row(1)]);
    for (const bad of ["x", "", `${id(1)}' or 1=1`, null]) {
      expect(await saveAstroLine(deps, BOSS, { id: bad, ...FORM })).toEqual({
        status: "not_found",
      });
      expect(await removeAstroLine(deps, BOSS, bad)).toEqual({ status: "not_found" });
    }
    expect(state.writes).toBe(0);
    expect(await saveAstroLine(deps, BOSS, { id: id(9), ...FORM })).toEqual({
      status: "not_found",
    });
    expect(await removeAstroLine(deps, BOSS, id(9))).toEqual({ status: "not_found" });
  });

  it("removes a line", async () => {
    const { deps, state } = memory([row(1), row(2)]);
    expect(await removeAstroLine(deps, BOSS, id(1))).toEqual({ status: "saved" });
    expect(state.rows.map((r) => r.id)).toEqual([id(2)]);
  });

  it("says unavailable when a write fails", async () => {
    const { deps } = memory([row(1)]);
    const down = vi.fn().mockRejectedValue(new Error("db down"));
    deps.admin.create = down;
    deps.admin.update = down;
    deps.admin.remove = down;
    expect(await addAstroLine(deps, BOSS, FORM)).toEqual({ status: "unavailable" });
    expect(await saveAstroLine(deps, BOSS, { id: id(1), ...FORM })).toEqual({
      status: "unavailable",
    });
    expect(await removeAstroLine(deps, BOSS, id(1))).toEqual({ status: "unavailable" });
  });

  it("stores unsafe text as typed text, never altered into markup", async () => {
    const { deps, state } = memory();
    const body = `<script>alert(1)</script> & "quotes"`;
    await addAstroLine(deps, BOSS, { ...FORM, body });
    expect(state.rows[0]?.body).toBe(body);
  });
});
