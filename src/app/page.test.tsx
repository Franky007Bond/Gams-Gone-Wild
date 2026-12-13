// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RootLayout, { metadata } from "./layout";
import HomePage from "./page";

describe("application shell bootstrap", () => {
  it("AC-01 home page renders the app heading", () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { level: 1, name: "Gams Gone Wild" })).toBeInTheDocument();
  });

  it("AC-01 root layout declares an English document and the app title", () => {
    const element = RootLayout({ children: null });
    expect(element.type).toBe("html");
    expect(element.props.lang).toBe("en");
    expect(metadata.title).toBe("Gams Gone Wild");
  });
});
