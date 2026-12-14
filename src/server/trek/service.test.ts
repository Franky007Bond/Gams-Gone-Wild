import { describe, expect, it } from "vitest";
import { readCountdown, readTrekSetting, saveTrekDate, type TrekDeps } from "./service";

const MEMBER = { id: "11111111-1111-4111-8111-111111111111" };
const BOSS = { id: "22222222-2222-4222-8222-222222222222" };

function memory(date: string | null = null) {
  const state = {
    date,
    organizers: [BOSS.id],
    writes: [] as (string | null)[],
    reached: [] as string[],
    fail: false,
    changed: true,
  };
  const deps: TrekDeps = {
    now: () => new Date("2026-12-14T12:00:00Z"),
    store: {
      async isOrganizer(userId) {
        if (state.fail) throw new Error("down");
        return state.organizers.includes(userId);
      },
      async readTrekDate() {
        state.reached.push("read");
        if (state.fail) throw new Error("down");
        return state.date;
      },
      async writeTrekDate(value) {
        state.reached.push("write");
        if (state.fail) throw new Error("down");
        state.writes.push(value);
        if (state.changed) state.date = value;
        return state.changed;
      },
    },
  };
  return { deps, state };
}

describe("REQ-016 trek date (FR-9.5 to FR-9.8, FR-10.5)", () => {
  it("AC-03 FR-9.6 a saved date gives every member a countdown", async () => {
    const { deps } = memory();
    expect(await saveTrekDate(deps, BOSS, "2027-07-23")).toEqual({
      status: "saved",
      cleared: false,
    });
    expect(await readCountdown(deps)).toEqual({ date: "2027-07-23", days: 221, weeks: 31 });
  });

  it("AC-03 FR-9.7 without a date there is no countdown", async () => {
    const { deps } = memory();
    expect(await readCountdown(deps)).toBeNull();
  });

  it("AC-03 FR-9.7 an empty value removes the date and hides the countdown", async () => {
    const { deps, state } = memory("2027-07-23");
    expect(await saveTrekDate(deps, BOSS, "")).toEqual({ status: "saved", cleared: true });
    expect(state.writes).toEqual([null]);
    expect(await readCountdown(deps)).toBeNull();
  });

  it("AC-03 an invalid date is refused and nothing is stored", async () => {
    const { deps, state } = memory("2027-07-23");
    expect(await saveTrekDate(deps, BOSS, "2027-02-30")).toEqual({
      status: "invalid",
      errors: { date: "invalid" },
    });
    expect(state.writes).toEqual([]);
    expect(state.date).toBe("2027-07-23");
  });

  it("AC-02 a Member who saves a date directly is denied and nothing is stored", async () => {
    const { deps, state } = memory("2027-07-23");
    expect(await saveTrekDate(deps, MEMBER, "2027-08-01")).toEqual({ status: "forbidden" });
    expect(await saveTrekDate(deps, MEMBER, "not a date")).toEqual({ status: "forbidden" });
    expect(state.writes).toEqual([]);
    expect(state.reached).toEqual([]);
  });

  it("AC-02 a Member cannot read the Organizer setting", async () => {
    const { deps, state } = memory("2027-07-23");
    expect(await readTrekSetting(deps, MEMBER)).toEqual({ status: "forbidden" });
    expect(state.reached).toEqual([]);
  });

  it("an Organizer reads the stored date for the form", async () => {
    const { deps } = memory("2027-07-23");
    expect(await readTrekSetting(deps, BOSS)).toEqual({ status: "ok", date: "2027-07-23" });
  });

  it("a store failure is a safe 'unavailable' and the countdown read throws for the page to catch", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await saveTrekDate(deps, BOSS, "2027-07-23")).toEqual({ status: "unavailable" });
    expect(await readTrekSetting(deps, BOSS)).toEqual({ status: "unavailable" });
    await expect(readCountdown(deps)).rejects.toThrow();
  });

  it("a save that changes no row is reported as unavailable, not as saved", async () => {
    const { deps, state } = memory();
    state.changed = false;
    expect(await saveTrekDate(deps, BOSS, "2027-07-23")).toEqual({ status: "unavailable" });
  });
});
