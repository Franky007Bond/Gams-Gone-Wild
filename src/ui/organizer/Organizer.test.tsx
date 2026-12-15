// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GroupHealthView } from "@/domain/health";
import type { MotivationAdminView } from "@/domain/motivation-admin";
import { CountdownCard } from "@/ui/trek/CountdownCard";
import { GroupHealthCards } from "./GroupHealthCards";
import { SuggestionItem } from "./SuggestionItem";
import { TrekDateForm } from "./TrekDateForm";

afterEach(cleanup);

const VIEW: GroupHealthView = {
  members: 9,
  activeThisWeek: 6,
  sessionsThisWeek: 11,
  hoursThisWeek: 14.5,
  sessionsTotal: 140,
  hoursTotal: 210.5,
  inactive: { kind: "count", count: 4 },
  pendingContent: 3,
  flaggedContent: 2,
};

describe("REQ-016 group health cards (FR-10.6, FR-13.3, FR-13.7)", () => {
  it("AC-04 shows the whole-group figures, the exact inactive count from 3, and the queue", () => {
    render(<GroupHealthCards view={VIEW} />);
    expect(screen.getByText("Members active this week").nextSibling).toHaveTextContent("6");
    expect(screen.getByText("Hours this week").nextSibling).toHaveTextContent("14.5");
    expect(
      screen.getByText("Members with no session for 14 days or more").nextSibling,
    ).toHaveTextContent("4");
    expect(screen.getByText("Suggestions waiting for review").nextSibling).toHaveTextContent("3");
    expect(screen.getByText("Items members reported").nextSibling).toHaveTextContent("2");
  });

  it("AC-04 SC-019 shows 'fewer than 3' and no smaller number for the inactive members", () => {
    render(<GroupHealthCards view={{ ...VIEW, inactive: { kind: "fewer_than_3" } }} />);
    const value = screen.getByText("Members with no session for 14 days or more").nextSibling;
    expect(value?.textContent).toBe("fewer than 3");
  });

  it("AC-04 shows no member name or list", () => {
    render(<GroupHealthCards view={VIEW} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("REQ-016 trek countdown card (FR-9.6)", () => {
  it("AC-03 shows the weeks to go", () => {
    render(<CountdownCard view={{ date: "2027-07-23", days: 221, weeks: 31 }} />);
    expect(screen.getByText("31 weeks to go")).toBeInTheDocument();
  });

  it("AC-03 shows days in the last week and a greeting on the day", () => {
    render(<CountdownCard view={{ date: "2027-07-23", days: 3, weeks: 0 }} />);
    expect(screen.getByText("3 days to go")).toBeInTheDocument();
    cleanup();
    render(<CountdownCard view={{ date: "2027-07-23", days: 0, weeks: 0 }} />);
    expect(screen.getByText("Trek day is here!")).toBeInTheDocument();
  });

  it("AC-03 uses the singular for one week and one day", () => {
    render(<CountdownCard view={{ date: "2027-07-23", days: 7, weeks: 1 }} />);
    expect(screen.getByText("1 week to go")).toBeInTheDocument();
    cleanup();
    render(<CountdownCard view={{ date: "2027-07-23", days: 1, weeks: 0 }} />);
    expect(screen.getByText("1 day to go")).toBeInTheDocument();
  });
});

describe("REQ-016 trek date form (FR-9.5, FR-9.7)", () => {
  const noop = async () => ({ status: "idle" as const });

  it("AC-03 shows the current date in the field and offers no route, distance, or ascent field", () => {
    render(<TrekDateForm action={noop} current="2027-07-23" />);
    expect(screen.getByLabelText("Trek start date")).toHaveValue("2027-07-23");
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryByLabelText(/route|distance|ascent/i)).toBeNull();
  });

  it("AC-03 says plainly that no date means no countdown", () => {
    render(<TrekDateForm action={noop} current={null} />);
    expect(screen.getByText(/countdown is hidden/)).toBeInTheDocument();
  });
});

describe("REQ-016 queue item (FR-10.2, FR-10.3, SC-009, SC-010)", () => {
  const actions = {
    save: async () => ({ status: "idle" as const }),
    reject: async () => ({ status: "idle" as const }),
    remove: async () => ({ status: "idle" as const }),
    check: async () => ({ status: "idle" as const }),
  };
  const VIDEO: MotivationAdminView = {
    id: "00000000-0000-4000-8000-000000000001",
    kind: "video",
    status: "pending",
    body: "<img src=x onerror=alert(1)> Stairs workout",
    attribution: null,
    href: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    flagged: false,
  };

  it("AC-01 a pending suggestion offers approve and reject, and a safe link", () => {
    render(
      <ul>
        <SuggestionItem item={VIDEO} actions={actions} />
      </ul>,
    );
    expect(screen.getByRole("button", { name: "Approve and publish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Reject/ })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Watch on YouTube/ });
    expect(link).toHaveAttribute("href", VIDEO.href);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("SC-010 suggested text is shown as text and never becomes markup", () => {
    const { container } = render(
      <ul>
        <SuggestionItem item={VIDEO} actions={actions} />
      </ul>,
    );
    expect(container.querySelector("img:not(.gw-astro-img)")).toBeNull();
    expect(screen.getByLabelText("Text")).toHaveValue(VIDEO.body);
  });

  it("SC-009 an address that failed the check is not offered as a link", () => {
    render(
      <ul>
        <SuggestionItem item={{ ...VIDEO, href: null }} actions={actions} />
      </ul>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("note")).toBeInTheDocument();
  });

  it("FR-10.3 a reported video can be cleared or removed after a confirmation", () => {
    render(
      <ul>
        <SuggestionItem item={{ ...VIDEO, status: "approved", flagged: true }} actions={actions} />
      </ul>,
    );
    expect(
      screen.getByRole("button", { name: /Video is fine, clear the report/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Remove/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("a quote has no video field and needs its author", () => {
    render(
      <ul>
        <SuggestionItem
          item={{ ...VIDEO, kind: "quote", href: null, videoUrl: "", attribution: "A hiker" }}
          actions={actions}
        />
      </ul>,
    );
    expect(screen.queryByLabelText("YouTube link")).toBeNull();
    expect(screen.getByLabelText("Who said it, or the video's creator")).toBeRequired();
  });
});
