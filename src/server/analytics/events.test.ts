import { describe, expect, it, vi } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { recordBrowserEvent, recordEvent } from "./events";

describe("SC-006 the event boundary", () => {
  it("counts every allowlisted event by name only", async () => {
    for (const name of ANALYTICS_EVENT_NAMES) {
      const increment = vi.fn(async () => {});
      expect(await recordEvent(name, () => ({ increment }))).toBe(true);
      expect(increment).toHaveBeenCalledExactlyOnceWith(name);
    }
  });

  it("refuses a name that is not on the allowlist without touching the counter", async () => {
    const counter = vi.fn();
    for (const name of ["motivation_viewed", "", undefined, 5, { name: "page_view" }]) {
      expect(await recordEvent(name, counter)).toBe(false);
    }
    expect(counter).not.toHaveBeenCalled();
  });

  it("never throws, whether the counter fails to start or to write", async () => {
    expect(
      await recordEvent("motivation_used", () => {
        throw new Error("no key");
      }),
    ).toBe(false);
    expect(
      await recordEvent("motivation_used", () => ({
        increment: async () => {
          throw new Error("down");
        },
      })),
    ).toBe(false);
  });
});

describe("REQ-019 AC-01 AC-02 the browser report", () => {
  it("AC-01 counts a page view or an import error by name only", async () => {
    for (const name of ["page_view", "import_error"]) {
      const increment = vi.fn(async () => {});
      expect(await recordBrowserEvent({ event: name }, () => ({ increment }))).toBe(true);
      expect(increment).toHaveBeenCalledExactlyOnceWith(name);
    }
  });

  it("AC-02 refuses a report with an extra field and touches nothing", async () => {
    const counter = vi.fn();
    const reports = [
      { event: "page_view", userId: "11111111-1111-4111-8111-111111111111" },
      { event: "page_view", cookie: "sb=1" },
      { event: "import_error", heartRate: 150 },
      { event: "page_view", path: "/organizer" },
      { event: "page_view", history: ["/a"] },
    ];
    for (const report of reports) expect(await recordBrowserEvent(report, counter)).toBe(false);
    expect(counter).not.toHaveBeenCalled();
  });

  it("AC-01 refuses an event the server counts for itself", async () => {
    const counter = vi.fn();
    for (const event of ["resource_opened", "favorite_saved", "activity_saved_import"]) {
      expect(await recordBrowserEvent({ event }, counter)).toBe(false);
    }
    expect(counter).not.toHaveBeenCalled();
  });

  it("never throws, whatever it is given", async () => {
    const increment = async () => {
      throw new Error("down");
    };
    expect(await recordBrowserEvent({ event: "page_view" }, () => ({ increment }))).toBe(false);
    for (const report of [null, undefined, "page_view", 1, [], { event: {} }]) {
      expect(await recordBrowserEvent(report)).toBe(false);
    }
  });
});
