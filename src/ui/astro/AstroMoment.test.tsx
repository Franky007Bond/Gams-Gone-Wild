// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AstroLineView } from "@/domain/astro-lines";
import { AstroMoment } from "./AstroMoment";
import { AstroProvider } from "./AstroProvider";
import { resetRecentLines } from "./history";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const lines = (count: number, situation: AstroLineView["situation"] = "logging"): AstroLineView[] =>
  Array.from({ length: count }, (_, i) => ({
    id: id(i + 1),
    situation,
    body: `Astro line ${i + 1}`,
    pose: i === 0 ? "summit" : null,
  }));

beforeEach(() => {
  resetRecentLines();
});
afterEach(cleanup);

function shown(): string[] {
  return screen.queryAllByText(/^Astro line \d+$/).map((el) => el.textContent ?? "");
}

describe("REQ-017 Astro moment", () => {
  it("AC-01 shows a catalogue line for the situation instead of the fixed text", () => {
    render(
      <AstroProvider lines={lines(6)} quiet={false} random={() => 0}>
        <AstroMoment message="Fixed text" situation="logging" />
      </AstroProvider>,
    );
    expect(screen.getByText("Astro line 1")).toBeInTheDocument();
    expect(screen.queryByText("Fixed text")).not.toBeInTheDocument();
  });

  it("AC-01 uses the line's pose when it has one", () => {
    render(
      <AstroProvider lines={lines(6)} quiet={false} random={() => 0}>
        <AstroMoment message="Fixed text" pose="wave" situation="logging" />
      </AstroProvider>,
    );
    expect(decodeURIComponent(screen.getByRole("img").getAttribute("src") ?? "")).toContain(
      "astro-flag.png",
    );
  });

  it("AC-01 never shows one of the last five lines again, across screens (remounts)", () => {
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const view = render(
        <AstroProvider lines={lines(8)} quiet={false}>
          <AstroMoment message="Fixed text" situation="logging" />
        </AstroProvider>,
      );
      seen.push(...shown());
      view.unmount();
      const lastFive = seen.slice(-6, -1);
      expect(lastFive).not.toContain(seen[seen.length - 1]);
    }
  });

  it("AC-01 two moments on one page do not show the same line", () => {
    render(
      <AstroProvider lines={lines(6)} quiet={false} random={() => 0}>
        <AstroMoment message="Fixed text" situation="logging" />
        <AstroMoment message="Fixed text" situation="logging" />
      </AstroProvider>,
    );
    const lines2 = shown();
    expect(lines2).toHaveLength(2);
    expect(new Set(lines2).size).toBe(2);
  });

  it("AC-01 keeps the fixed text when the situation has no lines or none is named", () => {
    render(
      <AstroProvider lines={lines(6, "badge")} quiet={false}>
        <AstroMoment message="Fixed one" situation="logging" />
        <AstroMoment message="Fixed two" />
      </AstroProvider>,
    );
    expect(screen.getByText("Fixed one")).toBeInTheDocument();
    expect(screen.getByText("Fixed two")).toBeInTheDocument();
  });

  it("AC-01 shows the fixed text with no provider at all", () => {
    render(<AstroMoment message="Fixed text" situation="logging" />);
    expect(screen.getByText("Fixed text")).toBeInTheDocument();
  });

  it("AC-01 keepMessage keeps the next-step text under the line", () => {
    render(
      <AstroProvider lines={lines(6, "empty")} quiet={false} random={() => 0}>
        <AstroMoment message="Log your first activity." situation="empty" keepMessage />
      </AstroProvider>,
    );
    expect(screen.getByText("Astro line 1")).toBeInTheDocument();
    expect(screen.getByText("Log your first activity.")).toBeInTheDocument();
  });
});

describe("REQ-017 AC-02 Quiet Astro", () => {
  it("AC-02 a celebration is small and shows the fixed text, not an extra line", () => {
    const { container } = render(
      <AstroProvider lines={lines(6)} quiet random={() => 0}>
        <AstroMoment message="Saved!" situation="logging" kind="celebration" />
      </AstroProvider>,
    );
    expect(screen.getByText("Saved!")).toBeInTheDocument();
    expect(shown()).toEqual([]);
    expect(container.querySelector(".gw-astro--sm")).not.toBeNull();
  });

  it("AC-02 a flavour message is silent", () => {
    const { container } = render(
      <AstroProvider lines={lines(6, "home")} quiet random={() => 0}>
        <AstroMoment message="Welcome home" situation="home" />
      </AstroProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("AC-02 errors and next-step messages stay", () => {
    render(
      <AstroProvider lines={lines(6, "error")} quiet random={() => 0}>
        <AstroMoment message="That file did not work." situation="error" kind="error" keepMessage />
        <AstroMoment message="Nothing here yet." situation="empty" />
      </AstroProvider>,
    );
    expect(screen.getByText("That file did not work.")).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
  });
});

describe("REQ-017 AC-03 AC-04 text is rendered as text", () => {
  it("AC-04 an Organizer's markup is shown literally, never run", () => {
    const body = `<img src=x onerror=alert(1)><script>alert(1)</script>`;
    const { container } = render(
      <AstroProvider lines={[{ id: id(1), situation: "logging", body, pose: null }]} quiet={false}>
        <AstroMoment message="Fixed text" situation="logging" />
      </AstroProvider>,
    );
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[src='x']")).toBeNull();
  });
});
