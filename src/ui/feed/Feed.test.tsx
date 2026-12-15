// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FeedItemView, GroupSummaryView } from "@/domain/feed";
import { text } from "@/ui/text";
import { FeedList } from "./FeedList";
import { GroupSummary } from "./GroupSummary";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

function item(over: Partial<FeedItemView> = {}, activity: Partial<FeedItemView["activity"]> = {}) {
  const base: FeedItemView = {
    activity: {
      id: "a1",
      memberId: "m1",
      date: "2026-12-10",
      durationMinutes: 90,
      distanceKm: 8.5,
      elevationGainM: 400,
      imported: false,
      type: "hiking_walking",
      notes: "Great views",
      numbersOnly: false,
      ...activity,
    },
    member: { id: "m1", displayName: "Bob", avatar: { kind: "emoji", value: "🐐" } },
    cheers: {
      counts: { fist_bump: 0, high_five: 0, flex: 0 },
      total: 0,
      mine: null,
      canCheer: true,
    },
    ...over,
  };
  return base;
}

describe("feed list (FR-6.1)", () => {
  it("AC-01 shows name, type, date, numbers, and note", () => {
    render(<FeedList items={[item()]} cheerAction={vi.fn()} removeAction={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Bob" })).toBeTruthy();
    expect(screen.getByText(/Hiking or walking/)).toBeTruthy();
    expect(screen.getByText("90 min · 8.5 km · 400 m ascent")).toBeTruthy();
    expect(screen.getByText("Great views")).toBeTruthy();
  });

  it("shows a friendly empty state", () => {
    render(<FeedList items={[]} cheerAction={vi.fn()} removeAction={vi.fn()} />);
    expect(screen.getByText(text.feed.empty)).toBeTruthy();
  });

  it("falls back to a neutral name and the first letter when there is no profile or emoji", () => {
    render(
      <FeedList items={[item({ member: null })]} cheerAction={vi.fn()} removeAction={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: text.feed.unknownMember })).toBeTruthy();
    const pose = item({
      member: {
        id: "m1",
        displayName: "Zed",
        avatar: { kind: "astro_pose", value: "astro-cheer" },
      },
    });
    render(<FeedList items={[pose]} cheerAction={vi.fn()} removeAction={vi.fn()} />);
    expect(screen.getAllByText("Z").length).toBeGreaterThan(0);
  });

  it("SC-010 renders a note containing markup as plain text", () => {
    const evil = item({}, { notes: "<img src=x onerror=alert(1)>" });
    const { container } = render(
      <FeedList items={[evil]} cheerAction={vi.fn()} removeAction={vi.fn()} />,
    );
    expect(container.querySelector("img:not(.gw-astro-img)")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
  });

  it("AC-03 shows an only-totals activity as numbers, with no type and no note", () => {
    const hidden = item({}, { type: null, notes: null, numbersOnly: true });
    render(<FeedList items={[hidden]} cheerAction={vi.fn()} removeAction={vi.fn()} />);
    expect(screen.getByText("90 min · 8.5 km · 400 m ascent")).toBeTruthy();
    expect(screen.getByText(text.feed.hiddenDetails)).toBeTruthy();
    expect(screen.queryByText(/Hiking/)).toBeNull();
  });

  it("marks imported and own activities", () => {
    const own = item(
      {
        cheers: {
          counts: { fist_bump: 1, high_five: 0, flex: 2 },
          total: 3,
          mine: null,
          canCheer: false,
        },
      },
      { imported: true },
    );
    render(<FeedList items={[own]} cheerAction={vi.fn()} removeAction={vi.fn()} />);
    expect(screen.getByText(text.activity.tags.imported)).toBeTruthy();
    expect(screen.getByText(text.feed.ownActivity)).toBeTruthy();
    expect(screen.getByText("Fist bump 1")).toBeTruthy();
    expect(screen.getByText("Flex 2")).toBeTruthy();
    // No cheer buttons on the member's own activity.
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("cheer controls (FR-6.2, FR-6.3)", () => {
  it("AC-02 gives a reaction through the action with the activity id and the chosen key", async () => {
    const cheer = vi.fn();
    render(<FeedList items={[item()]} cheerAction={cheer} removeAction={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: text.feed.cheers.flex }));
    expect(cheer).toHaveBeenCalledTimes(1);
    expect(cheer.mock.calls[0]![0]).toBe("a1");
    expect((cheer.mock.calls[0]![1] as FormData).get("reaction")).toBe("flex");
  });

  it("AC-02 shows the member's reaction as pressed and offers to remove it", async () => {
    const remove = vi.fn();
    const mine = item({
      cheers: {
        counts: { fist_bump: 1, high_five: 0, flex: 0 },
        total: 1,
        mine: "fist_bump",
        canCheer: true,
      },
    });
    render(<FeedList items={[mine]} cheerAction={vi.fn()} removeAction={remove} />);
    expect(
      screen.getByRole("button", { name: text.feed.cheers.fist_bump }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: text.feed.cheers.flex }).getAttribute("aria-pressed"),
    ).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: text.feed.removeCheer }));
    // React hands every form action a FormData after the bound arguments; only the id matters.
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.calls[0]![0]).toBe("a1");
  });

  it("offers no remove button before a reaction exists", () => {
    render(<FeedList items={[item()]} cheerAction={vi.fn()} removeAction={vi.fn()} />);
    expect(screen.queryByRole("button", { name: text.feed.removeCheer })).toBeNull();
  });
});

describe("compact home list", () => {
  it("shows entries and a link to the feed, with cheer counts but no buttons", () => {
    const cheered = item({
      cheers: {
        counts: { fist_bump: 0, high_five: 2, flex: 0 },
        total: 2,
        mine: null,
        canCheer: true,
      },
    });
    render(<FeedList items={[cheered, item()]} compact />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(`2 ${text.feed.cheerCount}`)).toBeTruthy();
    expect(screen.getByRole("link", { name: text.feed.openFeed }).getAttribute("href")).toBe(
      "/feed",
    );
  });
});

function summary(over: Partial<GroupSummaryView["highlights"]> = {}): GroupSummaryView {
  return {
    totals: { sessions: 12, totalMinutes: 3125, totalAscentM: 4200, totalDistanceKm: 80 },
    highlights: { mostVariedWeek: null, biggestComeback: null, ...over },
  };
}

describe("group totals and highlights (FR-6.4-FR-6.6)", () => {
  it("AC-04 shows total hours and ascent, and an encouraging empty state for highlights", () => {
    render(<GroupSummary summary={summary()} />);
    const totals = screen.getByText(text.feed.totals.time).closest("div")!;
    expect(within(totals).getByText("52 h 5 min")).toBeTruthy();
    expect(screen.getByText("4200 m")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText(text.feed.highlightsEmpty)).toBeTruthy();
  });

  it("AC-04 shows the most varied week and the biggest comeback without naming anyone", () => {
    render(
      <GroupSummary
        summary={summary({
          mostVariedWeek: { weekStart: "2026-12-07", types: 5 },
          biggestComeback: { weekStart: "2026-12-14", extraMinutes: 400 },
        })}
      />,
    );
    expect(screen.getByRole("heading", { name: text.feed.variedWeek })).toBeTruthy();
    expect(screen.getByText(/5 different activity types.*7 Dec/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: text.feed.comeback })).toBeTruthy();
    expect(screen.getByText(/6 h 40 min more training time.*14 Dec/)).toBeTruthy();
    expect(screen.queryByText(text.feed.highlightsEmpty)).toBeNull();
  });
});
