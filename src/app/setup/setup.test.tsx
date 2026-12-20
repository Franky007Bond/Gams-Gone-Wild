// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class Redirect extends Error {
  constructor(readonly target: string) {
    super(`redirect:${target}`);
  }
}
const redirect = vi.hoisted(() => vi.fn());
const needsSetup = vi.hoisted(() => vi.fn());
const readSetupComplete = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ redirect, usePathname: () => "/" }));
vi.mock("@/server/analytics/commands", () => ({ reportBrowserEvent: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/profile/commands", () => ({
  needsSetup,
  readSetupComplete,
  submitSetup: vi.fn(),
  submitSettings: vi.fn(),
  readOwnProfileSettings: vi.fn(),
}));
vi.mock("@/server/astro/commands", () => ({ readAstroContext: async () => null }));
vi.mock("@/server/badges/commands", () => ({ readOwnUnseenBadges: async () => null }));
vi.mock("@/server/goals/commands", () => ({
  submitGoal: vi.fn(),
  submitGoalPause: vi.fn(),
  submitGoalRemove: vi.fn(),
}));
vi.mock("@/ui/shell/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div data-shell>{children}</div>,
}));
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

import { text } from "@/ui/text";
import AppLayout from "../(app)/layout";
import SetupPage from "./page";
import SetupNextPage from "./next/page";

beforeEach(() => {
  vi.clearAllMocks();
  redirect.mockImplementation((target: string) => {
    throw new Redirect(target);
  });
});
afterEach(cleanup);

describe("AC-01 a member who has not finished setup does not get normal app access", () => {
  it("is sent to /setup before the shell renders", async () => {
    needsSetup.mockResolvedValue(true);
    await expect(AppLayout({ children: <p>secret</p> })).rejects.toThrow("redirect:/setup");
  });

  it("gets the shell once setup is complete", async () => {
    needsSetup.mockResolvedValue(false);
    render(await AppLayout({ children: <p>content</p> }));
    expect(screen.getByText("content")).toBeInTheDocument();
  });

  it("shows the setup form to a member who still needs it", async () => {
    readSetupComplete.mockResolvedValue(false);
    render(await SetupPage());
    expect(screen.getByRole("heading", { name: text.setup.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: text.setup.submit })).toBeInTheDocument();
  });

  it("sends a member who is already set up to the home screen instead of the form", async () => {
    readSetupComplete.mockResolvedValue(true);
    await expect(SetupPage()).rejects.toThrow("redirect:/");
  });
});

describe("AC-02 the optional first steps can be skipped", () => {
  it("offers a skip for the goal step and the install step, and a way into the app", async () => {
    readSetupComplete.mockResolvedValue(true);
    render(await SetupNextPage());
    const skips = screen.getAllByRole("link", { name: text.setup.next.skipStep });
    expect(skips).toHaveLength(2);
    for (const skip of skips) expect(skip).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: text.setup.next.done })).toHaveAttribute("href", "/");
  });

  it("does not offer the optional steps before setup is complete", async () => {
    readSetupComplete.mockResolvedValue(false);
    await expect(SetupNextPage()).rejects.toThrow("redirect:/setup");
  });
});
