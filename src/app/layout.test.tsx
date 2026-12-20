// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RootLayout, { metadata, viewport } from "./layout";
import HomePage from "./(app)/page";
import MorePage from "./(app)/more/page";
import AppLayout from "./(app)/layout";
import { PublicFrame } from "@/ui/shell/PublicFrame";

const readGoalsIfSignedIn = vi.hoisted(() => vi.fn());
const needsSetup = vi.hoisted(() => vi.fn(async () => false));

vi.mock("next/navigation", () => ({ usePathname: () => "/", redirect: vi.fn() }));
vi.mock("@/server/profile/commands", () => ({ needsSetup }));
vi.mock("@/server/astro/commands", () => ({ readAstroContext: async () => null }));
vi.mock("@/server/badges/commands", () => ({
  readOwnUnseenBadges: async () => null,
  readGroupBadgesIfSignedIn: async () => null,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/server/goals/commands", () => ({ readGoalsIfSignedIn }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("application shell routes", () => {
  it("AC-01 home page renders the app heading and the Astro artwork", async () => {
    readGoalsIfSignedIn.mockResolvedValue({
      weekStart: "2026-12-14",
      weekEnd: "2026-12-20",
      goals: [],
    });
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1, name: "Gams Gone Wild" })).toBeInTheDocument();
    const astro = screen.getAllByRole("img", { name: /Astro/ })[0];
    expect(decodeURIComponent(astro.getAttribute("src") ?? "")).toContain("/astro/astro-wave.png");
  });

  it("REQ-011 home shows the goal cards when goals load", async () => {
    readGoalsIfSignedIn.mockResolvedValue({
      weekStart: "2026-12-14",
      weekEnd: "2026-12-20",
      goals: [
        {
          id: "g",
          metric: "sessions",
          paused: false,
          target: 3,
          current: 1,
          percent: 33,
          level: 0,
        },
      ],
    });
    render(await HomePage());
    expect(screen.getByRole("heading", { name: "Your week" })).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 · 33% of your goal/)).toBeInTheDocument();
  });

  it("REQ-011 home still renders, with a gentle note, when goals cannot be loaded", async () => {
    readGoalsIfSignedIn.mockRejectedValue(new Error("db down: secret"));
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1, name: "Gams Gone Wild" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("could not load your goals");
    expect(document.body.textContent).not.toContain("secret");
  });

  it("REQ-011 home stays reachable without a session and shows no goal section", async () => {
    readGoalsIfSignedIn.mockResolvedValue(null);
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1, name: "Gams Gone Wild" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Astro/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Your week" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("AC-01 root layout declares an English document and the app title", () => {
    const element = RootLayout({ children: null });
    expect(element.type).toBe("html");
    expect(element.props.lang).toBe("en");
    expect(metadata.title).toBe("Gams Gone Wild");
  });

  it("AC-03 root layout declares install icons and respects the device safe area", () => {
    expect(metadata.icons.apple).toBe("/icons/apple-touch-icon.png");
    expect(viewport.viewportFit).toBe("cover");
    expect(viewport.colorScheme).toBe("light dark");
  });

  it("AC-01 signed-in screens are framed by the shell with phone and desktop navigation", async () => {
    const { container } = render(await AppLayout({ children: <p>inside</p> }));
    expect(container.querySelectorAll("nav")).toHaveLength(2);
    expect(screen.getByRole("main")).toHaveTextContent("inside");
  });

  it("AC-02 signed-out screens use a single centred card without app navigation", () => {
    const { container } = render(<PublicFrame>hello</PublicFrame>);
    expect(container.querySelector("nav")).toBeNull();
    expect(container.querySelector(".gw-public > .gw-card")).toHaveTextContent("hello");
  });

  it("AC-01 the More page is reachable content, not a data view", () => {
    render(<MorePage />);
    expect(screen.getByRole("heading", { name: "More" })).toBeInTheDocument();
  });
});
