import { describe, expect, it, vi } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { recordEvent } from "./events";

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
