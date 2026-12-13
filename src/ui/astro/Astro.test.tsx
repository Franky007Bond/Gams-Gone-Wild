// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Astro } from "./Astro";
import { AstroMoment } from "./AstroMoment";

afterEach(cleanup);

describe("Astro placeholder", () => {
  it("AC-04 shows the neutral placeholder labelled Astro with a text alternative", () => {
    const { container } = render(<Astro />);
    const figure = screen.getByRole("img", { name: "Astro, the group mascot" });
    expect(figure).toHaveAttribute("data-astro", "placeholder");
    expect(figure).toHaveTextContent("Astro");
    // Plain drawn shapes only: no bitmap, no external artwork.
    expect(container.querySelector("img, image, use")).toBeNull();
  });

  it("AC-04 mentions no Salesforce artwork anywhere in its output", () => {
    const { container } = render(<AstroMoment message="Hello" />);
    expect(container.innerHTML.toLowerCase()).not.toContain("salesforce");
  });

  it("AC-04 an Astro moment pairs the placeholder with its message as plain text", () => {
    const { container } = render(<AstroMoment message={'<img src=x onerror="alert(1)"> hi'} />);
    expect(screen.getByRole("img", { name: /Astro/ })).toBeInTheDocument();
    expect(container.querySelector("p")?.textContent).toBe('<img src=x onerror="alert(1)"> hi');
    expect(container.querySelector("p img")).toBeNull();
  });

  it("AC-04 accepts a custom text alternative and a size for later artwork", () => {
    render(<Astro alt="Astro waves hello" size="lg" />);
    expect(screen.getByRole("img", { name: "Astro waves hello" })).toHaveClass("gw-astro--lg");
  });
});
