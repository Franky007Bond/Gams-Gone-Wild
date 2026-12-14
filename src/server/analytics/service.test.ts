import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import type { UsageRow } from "@/domain/usage";
import { readUsageAnalytics, type UsageDeps } from "./service";

const MEMBER = { id: "11111111-1111-4111-8111-111111111111" };
const BOSS = { id: "22222222-2222-4222-8222-222222222222" };

const ROWS: UsageRow[] = [
  { eventName: "page_view", thisWeek: 40, last30Days: 120, total: 300 },
  { eventName: "import_error", thisWeek: 1, last30Days: 2, total: 5 },
];

/** In-memory store. Every method records that it was reached, so a refusal can be proven silent. */
function memory() {
  const state = {
    reached: [] as string[],
    windows: [] as unknown[],
    organizers: [BOSS.id],
    fail: false,
  };
  const deps: UsageDeps = {
    store: {
      async isOrganizer(userId) {
        state.reached.push("isOrganizer");
        if (state.fail) throw new Error("down");
        return state.organizers.includes(userId);
      },
      async usageTotals(window) {
        state.reached.push("usageTotals");
        state.windows.push(window);
        return ROWS;
      },
    },
    now: () => new Date("2026-12-16T10:00:00Z"),
  };
  return { state, deps };
}

describe("REQ-019 usage analytics (FR-10.7, FR-13.1, SC-001, SC-006)", () => {
  it("AC-03 an Organizer gets named aggregate counts for every FR-13.1 event", async () => {
    const { deps } = memory();
    const result = await readUsageAnalytics(deps, BOSS);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const events = result.view.groups.flatMap((group) => group.events);
    expect(events.map((event) => event.name).sort()).toEqual([...ANALYTICS_EVENT_NAMES].sort());
    expect(events.find((event) => event.name === "page_view")).toMatchObject({
      thisWeek: 40,
      last30Days: 120,
      total: 300,
    });
  });

  it("the window is built from the server's own date (Wednesday 16 December 2026)", async () => {
    const { deps, state } = memory();
    await readUsageAnalytics(deps, BOSS);
    expect(state.windows).toEqual([{ weekStart: "2026-12-14", monthStart: "2026-11-17" }]);
  });

  it("AC-04 a Member is refused and the counter is never read", async () => {
    const { deps, state } = memory();
    expect(await readUsageAnalytics(deps, MEMBER)).toEqual({ status: "forbidden" });
    expect(state.reached).toEqual(["isOrganizer"]);
  });

  it("AC-04 nothing in a refusal carries a count", async () => {
    const { deps } = memory();
    const body = JSON.stringify(await readUsageAnalytics(deps, MEMBER));
    expect(body).not.toMatch(/\d/);
  });

  it("fails closed and says nothing about the cause when persistence is down", async () => {
    const { deps, state } = memory();
    state.fail = true;
    expect(await readUsageAnalytics(deps, BOSS)).toEqual({ status: "unavailable" });
    expect(state.reached).toEqual(["isOrganizer"]);
  });

  it("the response names no member", async () => {
    const { deps } = memory();
    const body = JSON.stringify(await readUsageAnalytics(deps, BOSS));
    expect(body).not.toMatch(/userId|user_id|memberId|displayName|cookie|avatar/i);
  });
});
