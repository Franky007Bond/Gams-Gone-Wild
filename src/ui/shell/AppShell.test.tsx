// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";
import { MoreMenu } from "./MoreMenu";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

afterEach(() => {
  cleanup();
  pathname.value = "/";
});

const phoneNav = () => document.querySelector<HTMLElement>('nav[data-nav="phone"]')!;
const sidebar = () => document.querySelector<HTMLElement>('nav[data-nav="desktop"]')!;

describe("application shell", () => {
  it("AC-01 phone bottom bar shows five labelled entries with Log as the prominent centre action", () => {
    render(<AppShell>content</AppShell>);
    const links = within(phoneNav()).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Home",
      "Progress",
      "Log",
      "Motivation",
      "More",
    ]);
    const log = links[2]!;
    expect(log).toHaveAccessibleName("Log activity");
    expect(log).toHaveAttribute("href", "/log");
    expect(log).toHaveClass("gw-log-action");
    expect(links.filter((l) => l.classList.contains("gw-log-action"))).toHaveLength(1);
  });

  it("AC-02 desktop sidebar leads with a prominent Log activity button above the navigation list", () => {
    render(<AppShell>content</AppShell>);
    const bar = sidebar();
    const logButton = within(bar).getByRole("link", { name: "Log activity" });
    expect(logButton).toHaveClass("gw-button--primary");
    const items = within(bar).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Home",
      "Feed",
      "Progress",
      "Motivation",
      "Resources",
      "Profile",
      "Settings",
    ]);
    const list = within(bar).getByRole("list");
    expect(
      logButton.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("AC-02 shows the Organizer entry only when told the member is an Organizer", () => {
    const { unmount } = render(<AppShell>content</AppShell>);
    expect(within(sidebar()).queryByRole("link", { name: "Organizer" })).toBeNull();
    unmount();
    render(<AppShell isOrganizer>content</AppShell>);
    expect(within(sidebar()).getByRole("link", { name: "Organizer" })).toHaveAttribute(
      "href",
      "/organizer",
    );
  });

  it("AC-01 marks the current page with aria-current, not by color alone", () => {
    pathname.value = "/progress";
    render(<AppShell>content</AppShell>);
    const current = within(phoneNav()).getAllByRole("link", { current: "page" });
    expect(current.map((l) => l.textContent)).toEqual(["Progress"]);
    expect(within(sidebar()).getByRole("link", { name: "Progress", current: "page" })).toBeTruthy();
  });

  it("AC-01 offers a skip link and a focusable main landmark for keyboard users", () => {
    render(<AppShell>content</AppShell>);
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute(
      "href",
      "#main-content",
    );
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveTextContent("content");
  });

  it("AC-01 the More page lists the phone-only entries and hides Organizer by default", () => {
    render(<MoreMenu />);
    expect(screen.getByRole("heading", { level: 1, name: "More" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Feed",
      "Resources",
      "Profile",
      "Settings",
    ]);
  });
});
