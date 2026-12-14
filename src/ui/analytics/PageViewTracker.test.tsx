// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageViewTracker } from "./PageViewTracker";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

afterEach(() => {
  cleanup();
  path = "/";
});

describe("REQ-019 FR-13.1 SC-006 the page view tracker", () => {
  it("AC-01 reports one page_view with the event name and nothing else", () => {
    const report = vi.fn(async () => {});
    path = "/organizer/members";
    render(<PageViewTracker report={report} />);
    expect(report).toHaveBeenCalledExactlyOnceWith({ event: "page_view" });
    // The address is never part of what is sent.
    expect(JSON.stringify(report.mock.calls)).not.toContain("organizer");
  });

  it("reports again when the page changes, and not when it re-renders in place", () => {
    const report = vi.fn(async () => {});
    const { rerender } = render(<PageViewTracker report={report} />);
    rerender(<PageViewTracker report={report} />);
    expect(report).toHaveBeenCalledTimes(1);
    path = "/progress";
    rerender(<PageViewTracker report={report} />);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it("renders nothing and ignores a report that throws or rejects", async () => {
    for (const report of [
      () => {
        throw new Error("down");
      },
      async () => {
        throw new Error("down");
      },
    ]) {
      const { container, unmount } = render(<PageViewTracker report={report} />);
      expect(container.innerHTML).toBe("");
      await Promise.resolve();
      unmount();
    }
  });
});
