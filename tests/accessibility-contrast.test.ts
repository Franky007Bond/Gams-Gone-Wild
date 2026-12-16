import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// REQ-023 AC-01: every text, control, focus-ring, and graphic pair the stylesheet defines meets
// WCAG 2.2 AA in both modes (NFR-3.1): 4.5:1 for normal text, 3:1 for large text, UI components,
// focus indicators, and essential graphics. The pairs are read from src/app/globals.css, so a new
// token value that breaks a pair fails here.

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const darkAt = css.indexOf("@media (prefers-color-scheme: dark)");
const darkEnd = css.indexOf("/* ---------- Base", darkAt);

function declarations(scope: string): Record<string, string> {
  return Object.fromEntries(
    [...scope.matchAll(/--gw-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
  );
}

const light = declarations(css.slice(0, darkAt));
const dark = { ...light, ...declarations(css.slice(darkAt, darkEnd)) };

/** Resolves `var(--gw-x)` chains to a hex color. */
function color(vars: Record<string, string>, name: string): string {
  let value: string | undefined = vars[name];
  for (let depth = 0; depth < 5 && value !== undefined && !value.startsWith("#"); depth++) {
    const ref: RegExpMatchArray | null = value.match(/^var\(--gw-([\w-]+)\)$/);
    value = ref ? vars[ref[1]!] : undefined;
  }
  expect(value, `--gw-${name} resolves to a hex color`).toMatch(/^#[0-9a-f]{6}$/i);
  return value!;
}

function channel(hex: string, i: number): number {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const UI = 3;

// [foreground token, background token, minimum ratio, what it is]
type Pair = [string, string, number, string];

const PAIRS: Pair[] = [
  // Body text and muted text on the page and on cards.
  ["on-surface", "surface", TEXT, "body text on the page"],
  ["on-surface", "surface-container", TEXT, "body text on a card"],
  ["on-surface-muted", "surface", TEXT, "muted text on the page"],
  ["on-surface-muted", "surface-container", TEXT, "muted text on a card"],
  // Controls: the border or outline that marks them, and their labels.
  ["outline", "surface", UI, "outline against the page"],
  ["outline", "surface-container", UI, "outline against a card or field"],
  ["button-primary-fg", "button-primary-bg", TEXT, "primary button label"],
  ["button-primary-border", "surface", UI, "primary button border against the page"],
  ["button-secondary-fg", "surface", TEXT, "secondary button label"],
  ["button-secondary-border", "surface", UI, "secondary button border"],
  ["button-tertiary-fg", "surface", TEXT, "tertiary button label"],
  ["button-tertiary-border", "surface", UI, "tertiary button border"],
  // Selected chip: label on the deep fill, and its border against the card.
  ["on-primary", "primary", TEXT, "selected chip label"],
  ["on-surface", "surface-container", UI, "selected chip border"],
  // Focus ring on every surface it can sit next to.
  ["focus", "surface", UI, "focus ring on the page"],
  ["focus", "surface-container", UI, "focus ring on a card"],
  // Essential graphics: bars and progress fills.
  ["graphic", "surface", UI, "progress and chart fill on the page"],
  ["graphic", "surface-container", UI, "progress and chart fill on a card"],
];

describe("REQ-023 contrast (NFR-3.1)", () => {
  for (const [mode, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    for (const [fg, bg, minimum, what] of PAIRS) {
      it(`AC-01 ${mode} mode: ${what} is at least ${minimum}:1`, () => {
        const ratio = contrast(color(vars, fg), color(vars, bg));
        expect(ratio, `${fg} on ${bg}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(minimum);
      });
    }
  }

  it("AC-01 the accent colors used for text are the accessible ones, in light mode", () => {
    // Bright sunrise pink and orange are decorative (DESIGN.md Colors): no text or control uses them.
    const roles = Object.entries(light).filter(([name]) => /^button-.*-(fg|border)$/.test(name));
    expect(roles.length).toBeGreaterThan(0);
    for (const [, value] of roles) {
      expect(value).not.toMatch(/sunrise/);
    }
  });

  it("AC-01 the contrast helper reproduces known reference values", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  it("AC-05 the chart passes mode tokens, not fixed colors, to the plot", () => {
    const chart = readFileSync(join(process.cwd(), "src/ui/charts/BarSeriesChart.tsx"), "utf8");
    expect(chart).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
    expect(chart).toContain('fill="var(--gw-graphic)"');
    expect(chart).toContain('"var(--gw-on-surface)"');
  });
});
