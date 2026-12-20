// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BadgeShelfView, GroupBadgeView } from "@/domain/badges";
import { text } from "@/ui/text";
import { BadgeShelf } from "./BadgeShelf";
import { GroupBadges } from "./GroupBadges";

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

const shelf: BadgeShelfView = {
  earned: [
    {
      key: "molehill",
      name: "Molehill",
      description: "500 m of climbing",
      family: "climbing",
      earnedAt: "2026-12-10T08:00:00Z",
    },
  ],
  teasers: [
    {
      key: "rifugio",
      name: "First Rifugio",
      description: "1,000 m of climbing",
      family: "climbing",
      progress: { current: 600, target: 1000 },
    },
    {
      key: "whisperer",
      name: "Data Whisperer",
      description: "Import a file",
      family: "one_off",
      progress: null,
    },
  ],
};

describe("badge shelf (FR-5.5)", () => {
  it("AC-03 shows earned badges with their family and date, and teasers for the next ones", () => {
    render(<BadgeShelf view={shelf} />);
    const earned = screen.getByRole("region", { name: text.badges.earnedTitle });
    expect(within(earned).getByText("Molehill")).toBeInTheDocument();
    expect(within(earned).getByText(/Climbing · Earned 2026-12-10/)).toBeInTheDocument();
    const next = screen.getByRole("region", { name: text.badges.nextTitle });
    expect(within(next).getByText("First Rifugio")).toBeInTheDocument();
    expect(within(next).getByText("Data Whisperer")).toBeInTheDocument();
  });

  it("shows teaser progress as a bar with a text value, and none when there is no number", () => {
    render(<BadgeShelf view={shelf} />);
    const bar = screen.getByRole("progressbar", {
      name: `${text.badges.progressLabel} First Rifugio`,
    });
    expect(bar).toHaveAttribute("value", "600");
    expect(bar).toHaveAttribute("max", "1000");
    expect(screen.getByText(`600 ${text.badges.of} 1000`)).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
  });

  it("is friendly when nothing is earned yet or everything is", () => {
    render(<BadgeShelf view={{ earned: [], teasers: [] }} />);
    expect(screen.getByText(text.badges.emptyEarned)).toBeInTheDocument();
    expect(screen.getByText(text.badges.emptyNext)).toBeInTheDocument();
  });

  it("SC-010 renders catalogue text as text, never as markup", () => {
    const hostile: BadgeShelfView = {
      earned: [
        {
          key: "x",
          name: "<img src=x onerror=alert(1)>",
          description: "<b>bold</b>",
          family: "one_off",
          earnedAt: "2026-12-10T08:00:00Z",
        },
      ],
      teasers: [],
    };
    const { container } = render(<BadgeShelf view={hostile} />);
    // The only pictures are Astro and the badge's own icon, whose path comes from the key,
    // never from the catalogue text.
    expect(container.querySelector("img:not(.gw-astro-img):not(.gw-badge-icon)")).toBeNull();
    expect(container.querySelectorAll("img.gw-badge-icon")).toHaveLength(1);
    expect(container.querySelector(".gw-badge-icon")).toHaveAttribute("src", "/badges/x.png");
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByText("<b>bold</b>")).toBeInTheDocument();
  });
});

describe("group badges on the home screen (FR-5.6)", () => {
  const badges: GroupBadgeView[] = [
    {
      key: "s1",
      name: "Group Summit I",
      description: "10,000 m together",
      earnedAt: "2026-12-10T08:00:00Z",
    },
  ];

  it("lists the group badges and links to the member's shelf", () => {
    render(<GroupBadges badges={badges} />);
    expect(screen.getByText("Group Summit I")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: text.badges.openShelf })).toHaveAttribute(
      "href",
      "/badges",
    );
  });

  it("invites instead of showing an empty list", () => {
    render(<GroupBadges badges={[]} />);
    expect(screen.getByText(text.badges.groupEmpty)).toBeInTheDocument();
  });
});
