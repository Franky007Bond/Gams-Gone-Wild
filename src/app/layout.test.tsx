// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RootLayout, { metadata, viewport } from "./layout";
import HomePage from "./(app)/page";
import MorePage from "./(app)/more/page";
import AppLayout from "./(app)/layout";
import { PublicFrame } from "@/ui/shell/PublicFrame";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

afterEach(cleanup);

describe("application shell routes", () => {
  it("AC-01 home page renders the app heading and the Astro placeholder", () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { level: 1, name: "Gams Gone Wild" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Astro/ })).toHaveAttribute(
      "data-astro",
      "placeholder",
    );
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

  it("AC-01 signed-in screens are framed by the shell with phone and desktop navigation", () => {
    const { container } = render(AppLayout({ children: <p>inside</p> }));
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
