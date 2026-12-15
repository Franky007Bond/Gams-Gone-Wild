import { describe, expect, it, vi } from "vitest";
import { runKeepAlive } from "./keep-alive";

describe("runKeepAlive (SC-014, AC-04)", () => {
  it("makes one read-only call and reports success", async () => {
    const ping = vi.fn(async () => {});
    expect(await runKeepAlive({ ping })).toBe(true);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it("reports failure instead of throwing, and does not retry", async () => {
    const ping = vi.fn(async () => {
      throw new Error("db down");
    });
    expect(await runKeepAlive({ ping })).toBe(false);
    expect(ping).toHaveBeenCalledTimes(1);
  });
});
