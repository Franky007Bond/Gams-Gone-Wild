// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ASTRO_POSE_FILES, ASTRO_POSES } from "@/domain/astro";
import { Astro } from "./Astro";
import { AstroMoment } from "./AstroMoment";

afterEach(cleanup);

// next/image serves a resized version through /_next/image?url=<encoded source path>.
function shownFile(): string {
  const src = screen.getByRole("img").getAttribute("src") ?? "";
  const url = new URL(src, "http://localhost").searchParams.get("url") ?? src;
  return decodeURIComponent(url);
}

describe("REQ-029 Astro artwork", () => {
  it.each(ASTRO_POSES)("AC-01 shows the %s pose with its text alternative", (pose) => {
    render(<Astro pose={pose} alt="Astro, the group mascot" />);
    expect(screen.getByRole("img", { name: "Astro, the group mascot" })).toBeInTheDocument();
    expect(shownFile()).toBe(`/astro/${ASTRO_POSE_FILES[pose]}`);
  });

  it("AC-02 shows the wave pose when no pose is given", () => {
    render(<Astro />);
    expect(shownFile()).toBe("/astro/astro-wave.png");
  });

  it("AC-02 shows the wave pose for a key outside the twelve, without throwing", () => {
    for (const pose of ["../secret", "astro-wave", "", "constructor", "__proto__"]) {
      cleanup();
      render(<Astro pose={pose} />);
      expect(shownFile()).toBe("/astro/astro-wave.png");
    }
  });

  it("AC-03 falls back to the closest pose when the file cannot load, keeping the alternative", () => {
    render(<Astro pose="celebrate" alt="Astro dances" />);
    fireEvent.error(screen.getByRole("img", { name: "Astro dances" }));
    expect(screen.getByRole("img", { name: "Astro dances" })).toBeInTheDocument();
    expect(shownFile()).toBe("/astro/astro-armsup.png");
  });

  it("AC-03 falls back to wave for a non-celebratory pose and to cheer for a failed wave", () => {
    render(<Astro pose="think" />);
    fireEvent.error(screen.getByRole("img"));
    expect(shownFile()).toBe("/astro/astro-wave.png");
    cleanup();
    render(<Astro />);
    fireEvent.error(screen.getByRole("img"));
    expect(shownFile()).toBe("/astro/astro-armsup.png");
  });

  it("AC-03 a second load failure leaves the text alternative and does not loop", () => {
    render(<Astro pose="think" alt="Astro thinks" />);
    fireEvent.error(screen.getByRole("img"));
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("img", { name: "Astro thinks" })).toBeInTheDocument();
  });

  it("AC-05 renders no placeholder markup, marker or label text", () => {
    const { container } = render(<Astro />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("[data-astro]")).toBeNull();
    expect(container).toHaveTextContent("");
  });

  it("accepts a size", () => {
    render(<Astro alt="Astro waves hello" size="lg" />);
    expect(screen.getByRole("img", { name: "Astro waves hello" }).parentElement).toHaveClass(
      "gw-astro--lg",
    );
  });

  it("an Astro moment pairs the artwork with its message as plain text", () => {
    const { container } = render(
      <AstroMoment message={'<img src=x onerror="alert(1)"> hi'} pose="cheer" />,
    );
    expect(screen.getByRole("img", { name: /Astro/ })).toBeInTheDocument();
    expect(shownFile()).toBe("/astro/astro-armsup.png");
    expect(container.querySelector("p")?.textContent).toBe('<img src=x onerror="alert(1)"> hi');
    expect(container.querySelector("p img")).toBeNull();
  });
});
