// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ANALYTICS_EVENT_NAMES } from "@/domain/analytics-events";
import { toUsageView } from "@/domain/usage";
import { text } from "@/ui/text";
import { UsageTable } from "./UsageTable";

afterEach(cleanup);

const VIEW = toUsageView([
  { eventName: "page_view", thisWeek: 40, last30Days: 120, total: 300 },
  { eventName: "import_error", thisWeek: 1, last30Days: 2, total: 5 },
]);

describe("REQ-019 usage table (FR-10.7, FR-13.1)", () => {
  it("AC-03 shows every counted event by its plain label, with the three totals", () => {
    render(<UsageTable view={VIEW} />);
    const row = screen.getByRole("row", { name: new RegExp(text.usageAnalytics.events.page_view) });
    const cells = within(row).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual(["40", "120", "300"]);
    for (const name of ANALYTICS_EVENT_NAMES) {
      expect(
        screen.getByRole("rowheader", { name: text.usageAnalytics.events[name] }),
      ).toBeTruthy();
    }
  });

  it("an event that was never counted shows zeros, not a gap", () => {
    render(<UsageTable view={VIEW} />);
    const row = screen.getByRole("row", {
      name: new RegExp(text.usageAnalytics.events.resource_opened),
    });
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["0", "0", "0"]);
  });

  it("is a labelled table per group, so the numbers do not rely on colour", () => {
    render(<UsageTable view={VIEW} />);
    expect(screen.getAllByRole("table")).toHaveLength(VIEW.groups.length);
    expect(
      screen.getAllByRole("columnheader", { name: text.usageAnalytics.columns.total }),
    ).toHaveLength(VIEW.groups.length);
    for (const group of VIEW.groups) {
      expect(
        screen.getByRole("heading", { name: text.usageAnalytics.groups[group.id] }),
      ).toBeTruthy();
    }
  });
});
