import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "./analytics-events";
import {
  BROWSER_EVENT_NAMES,
  parseBrowserEvent,
  toUsageView,
  USAGE_GROUPS,
  usageWindow,
  type UsageRow,
} from "./usage";

// REQ-019 domain tests. Names carry the acceptance criterion they verify.

describe("AC-01 the browser may report only page views and import errors", () => {
  it.each(BROWSER_EVENT_NAMES)("accepts exactly { event: %s }", (name) => {
    expect(parseBrowserEvent({ event: name })).toBe(name);
  });

  it("every browser event is on the FR-13.1 allowlist", () => {
    for (const name of BROWSER_EVENT_NAMES) expect(ANALYTICS_EVENT_NAMES).toContain(name);
  });

  it("refuses events the server counts for itself, so a browser cannot inflate them", () => {
    for (const name of ANALYTICS_EVENT_NAMES) {
      if ((BROWSER_EVENT_NAMES as readonly string[]).includes(name)) continue;
      expect(parseBrowserEvent({ event: name }), name).toBeNull();
    }
  });

  it("refuses names that are not on the allowlist at all", () => {
    for (const event of ["motivation_viewed", "", "PAGE_VIEW", "page_view ", 5, null, undefined]) {
      expect(parseBrowserEvent({ event }), String(event)).toBeNull();
    }
  });
});

describe("AC-02 an extra field, identity, cookie, health value, or history is refused whole", () => {
  it.each([
    ["a user id", { event: "page_view", userId: "11111111-1111-4111-8111-111111111111" }],
    ["a cookie", { event: "page_view", cookie: "sb-token=abc" }],
    ["a health value", { event: "page_view", heartRate: 151 }],
    ["raw import data", { event: "import_error", file: "<gpx>…</gpx>", points: [1, 2] }],
    ["viewing history", { event: "page_view", history: ["/motivation", "/resources"] }],
    ["a path", { event: "page_view", path: "/organizer/members" }],
    ["a count", { event: "page_view", count: 1000 }],
  ])("refuses a report that carries %s", (_label, report) => {
    expect(parseBrowserEvent(report)).toBeNull();
  });

  it("refuses a report without the event, or with other keys instead", () => {
    expect(parseBrowserEvent({})).toBeNull();
    expect(parseBrowserEvent({ name: "page_view" })).toBeNull();
  });

  it("refuses anything that is not a plain object", () => {
    class Report {
      event = "page_view";
    }
    for (const report of [
      "page_view",
      42,
      true,
      null,
      undefined,
      ["page_view"],
      new Report(),
      new Date(),
      new Map([["event", "page_view"]]),
    ]) {
      expect(parseBrowserEvent(report)).toBeNull();
    }
  });

  it("accepts a plain object with no prototype, which is how some parsers build one", () => {
    const report = Object.assign(Object.create(null), { event: "import_error" });
    expect(parseBrowserEvent(report)).toBe("import_error");
  });

  it("does not trust an inherited key", () => {
    const report = Object.create({ event: "page_view" });
    expect(parseBrowserEvent(report)).toBeNull();
  });
});

describe("usage window (the server's own calendar day)", () => {
  it("runs from Monday of the week and 29 days back, so the last 30 days include today", () => {
    // Wednesday 16 December 2026.
    expect(usageWindow("2026-12-16")).toEqual({
      weekStart: "2026-12-14",
      monthStart: "2026-11-17",
    });
  });

  it("on a Sunday the week still starts on the Monday before", () => {
    expect(usageWindow("2026-12-20").weekStart).toBe("2026-12-14");
  });

  it("crosses a year boundary", () => {
    expect(usageWindow("2027-01-05")).toEqual({
      weekStart: "2027-01-04",
      monthStart: "2026-12-07",
    });
  });
});

describe("the dashboard groups", () => {
  it("cover every FR-13.1 event exactly once", () => {
    const grouped = USAGE_GROUPS.flatMap((group) => group.events);
    expect([...grouped].sort()).toEqual([...ANALYTICS_EVENT_NAMES].sort());
  });
});

describe("AC-03 the usage view", () => {
  const rows: UsageRow[] = [
    { eventName: "page_view", thisWeek: 40, last30Days: 120, total: 300 },
    { eventName: "motivation_used", thisWeek: 3, last30Days: 9, total: 12 },
  ];

  it("lists every allowlisted event, with zeros for one that has not been counted", () => {
    const view = toUsageView(rows);
    const events = view.groups.flatMap((group) => group.events);
    expect(events.map((event) => event.name).sort()).toEqual([...ANALYTICS_EVENT_NAMES].sort());
    expect(events.find((event) => event.name === "page_view")).toEqual({
      name: "page_view",
      thisWeek: 40,
      last30Days: 120,
      total: 300,
    });
    expect(events.find((event) => event.name === "resource_opened")).toEqual({
      name: "resource_opened",
      thisWeek: 0,
      last30Days: 0,
      total: 0,
    });
  });

  it("with no rows at all every figure is zero", () => {
    const view = toUsageView([]);
    for (const event of view.groups.flatMap((group) => group.events)) {
      expect([event.thisWeek, event.last30Days, event.total]).toEqual([0, 0, 0]);
    }
  });

  it("drops a row whose name is not on the allowlist", () => {
    const view = toUsageView([
      ...rows,
      { eventName: "heart_rate_logged", thisWeek: 9, last30Days: 9, total: 9 },
    ]);
    expect(JSON.stringify(view)).not.toContain("heart_rate_logged");
  });

  it("turns a bad number into zero and keeps whole numbers", () => {
    const view = toUsageView([
      { eventName: "page_view", thisWeek: Number.NaN, last30Days: -4, total: 7.9 },
    ]);
    expect(view.groups[0]!.events[0]).toEqual({
      name: "page_view",
      thisWeek: 0,
      last30Days: 0,
      total: 7,
    });
  });

  it("carries event names and counts only: no member, cookie, or history field", () => {
    const view = toUsageView(rows);
    expect(Object.keys(view)).toEqual(["groups"]);
    for (const group of view.groups) {
      expect(Object.keys(group).sort()).toEqual(["events", "id"]);
      for (const event of group.events) {
        expect(Object.keys(event).sort()).toEqual(["last30Days", "name", "thisWeek", "total"]);
      }
    }
  });
});
