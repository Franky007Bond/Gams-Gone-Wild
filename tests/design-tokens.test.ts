import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const design = readFileSync(join(root, "_docs/DESIGN.md"), "utf8").replaceAll("\r\n", "\n");
const front = design.split("\n---\n")[0]!;

/** Reads `key: "#hex"` from one indented block of the DESIGN.md front matter. */
function block(name: string, indent = 0): string {
  const start = front.search(new RegExp(`^ {${indent}}${name}:\\s*$`, "m"));
  expect(start, `DESIGN.md block ${name}`).toBeGreaterThanOrEqual(0);
  const rest = front.slice(start).split("\n").slice(1);
  const lines: string[] = [];
  for (const line of rest) {
    if (line.trim() === "") continue;
    if (line.length - line.trimStart().length <= indent) break;
    lines.push(line);
  }
  return lines.join("\n");
}

function hexes(source: string): Record<string, string> {
  return Object.fromEntries(
    [...source.matchAll(/^\s*([\w-]+):\s*"(#[0-9A-Fa-f]{6})"/gm)].map((m) => [m[1]!, m[2]!]),
  );
}

/** Variable values declared in the first matching CSS block, lower-cased. */
function cssVars(scope: string): Record<string, string> {
  return Object.fromEntries(
    [...scope.matchAll(/--gw-([\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1]!,
      m[2]!.trim().toLowerCase(),
    ]),
  );
}

const lightCss = cssVars(css.slice(0, css.indexOf("@media (prefers-color-scheme: dark)")));
const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
const darkCss = cssVars(css.slice(darkStart, css.indexOf("/* ---------- Base", darkStart)));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("design tokens match _docs/DESIGN.md", () => {
  it("AC-01 brand colors are defined with the specified values", () => {
    const brand = hexes(front.split("\n  light:")[0]!);
    expect(Object.keys(brand).length).toBeGreaterThanOrEqual(7);
    for (const [name, value] of Object.entries(brand)) {
      expect(lightCss[name], `--gw-${name}`).toBe(value.toLowerCase());
    }
  });

  it("AC-01 light and dark mode colors are defined with the specified values", () => {
    for (const [mode, vars] of [
      ["light", lightCss],
      ["dark", darkCss],
    ] as const) {
      const tokens = hexes(block(mode, 2));
      expect(Object.keys(tokens)).toEqual([
        "surface",
        "surface-container",
        "on-surface",
        "on-surface-muted",
        "outline",
        "focus",
      ]);
      for (const [name, value] of Object.entries(tokens)) {
        expect(vars[name], `${mode} --gw-${name}`).toBe(value.toLowerCase());
      }
    }
  });

  it("AC-01 spacing, radius, and font tokens match", () => {
    const px = (section: string, name: string) =>
      block(section).match(new RegExp(`^\\s*${name}:\\s*(\\d+)px`, "m"))![1] + "px";
    for (const name of ["xs", "sm", "md", "lg", "xl", "xxl"]) {
      expect(lightCss[`space-${name}`]).toBe(px("spacing", name));
    }
    for (const name of ["sm", "md", "lg"]) {
      expect(lightCss[`radius-${name}`]).toBe(px("rounded", name));
    }
    expect(lightCss["radius-full"]).toBe("9999px");
    expect(lightCss.font).toContain("system-ui");
    expect(css).not.toMatch(/@font-face|@import|url\(/);
  });

  it("AC-01 forbids gradients, glass, and neon glow (DESIGN.md Don'ts)", () => {
    expect(css).not.toMatch(/gradient\(|backdrop-filter|filter:\s*blur/);
  });

  it("AC-02 the sidebar layout appears from a desktop breakpoint and the bottom bar hides", () => {
    const desktop = css.slice(
      css.indexOf("@media (min-width: 900px)", css.indexOf(".gw-sidebar {")),
    );
    expect(desktop).toMatch(/\.gw-bottom-nav\s*{\s*display:\s*none/);
    expect(desktop).toMatch(/\.gw-sidebar\s*{[^}]*display:\s*block/);
  });

  it("AC-01 reduced motion is respected and focus is a visible 2 px ring", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(css).toMatch(
      /:focus-visible\s*{\s*outline:\s*2px solid var\(--gw-focus\);\s*outline-offset:\s*2px/,
    );
  });
});

describe("contrast of the shell color pairs (NFR-3.1)", () => {
  const modes = [
    ["light", lightCss],
    ["dark", darkCss],
  ] as const;

  /** Resolves `var(--gw-x)` through the mode's own values, then the base values. */
  function resolve(vars: Record<string, string>, name: string): string {
    const value = vars[name] ?? lightCss[name]!;
    const ref = value.match(/^var\(--gw-([\w-]+)\)$/);
    return ref ? resolve(vars, ref[1]!) : value;
  }

  for (const [mode, vars] of modes) {
    const c = (name: string) => resolve(vars, name);
    const pageAndCard = [c("surface"), c("surface-container")];

    it(`AC-01 text meets 4.5:1 on page and card surfaces in ${mode} mode`, () => {
      for (const bg of pageAndCard) {
        expect(contrast(c("on-surface"), bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c("on-surface-muted"), bg)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`AC-01 outlines and the focus ring meet 3:1 in ${mode} mode`, () => {
      for (const bg of pageAndCard) {
        expect(contrast(c("outline"), bg)).toBeGreaterThanOrEqual(3);
        expect(contrast(c("focus"), bg)).toBeGreaterThanOrEqual(3);
      }
    });

    it(`AC-01 button label and border pairs meet contrast in ${mode} mode`, () => {
      expect(contrast(c("button-primary-fg"), c("button-primary-bg"))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c("button-secondary-fg"), c("surface"))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c("button-tertiary-fg"), c("surface"))).toBeGreaterThanOrEqual(4.5);
      // The button edge must separate it from the page (3:1), whatever its fill.
      for (const role of ["primary", "secondary", "tertiary"]) {
        expect(contrast(c(`button-${role}-border`), c("surface"))).toBeGreaterThanOrEqual(3);
      }
    });
  }
});
