import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// REQ-023: source-level checks of the accessibility rules that hold for every screen. They read the
// stylesheet and the component source, so a new component or rule that breaks one fails in CI
// before a browser is involved. e2e/accessibility.spec.ts checks the same rules in a real browser.

const root = process.cwd();
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");

function walk(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const isTest = (path: string) => /\.test\.tsx?$/.test(path);
const components = walk("src").filter((path) => path.endsWith(".tsx") && !isTest(path));
const source = (path: string) => readFileSync(join(root, path), "utf8");

/** The declaration block of the rule whose selector is exactly `selector` (first match). */
function rule(selector: string): string {
  const start = css.search(
    new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} {`, "m"),
  );
  expect(start, `globals.css has a rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
}

function px(selector: string, property: string): number {
  const value = rule(selector).match(new RegExp(`${property}:\\s*(\\d+)px`));
  expect(value, `${selector} sets ${property} in px`).not.toBeNull();
  return Number(value![1]);
}

describe("REQ-023 touch targets (NFR-3.2)", () => {
  const targets: [string, number][] = [
    [".gw-button", 48],
    [".gw-button--tertiary", 44],
    [".gw-field input,\n.gw-field select", 48],
    [".gw-chip span", 44],
    [".gw-details summary", 44],
    [".gw-check", 44],
    [".gw-nav-link", 44],
  ];
  for (const [selector, minimum] of targets) {
    it(`AC-03 ${selector.replace("\n", " ")} is at least ${minimum} px tall`, () => {
      expect(px(selector, "min-height")).toBeGreaterThanOrEqual(minimum);
    });
  }

  it("AC-03 the raised Log action is at least 44 px square and sits in the fixed bottom bar", () => {
    expect(px(".gw-log-action", "width")).toBeGreaterThanOrEqual(44);
    expect(px(".gw-log-action", "height")).toBeGreaterThanOrEqual(44);
    expect(rule(".gw-bottom-nav")).toMatch(/position:\s*fixed/);
    expect(rule(".gw-bottom-nav")).toMatch(/inset:\s*auto 0 0 0/);
  });

  it("AC-03 every button in a component carries the button class, so none is smaller than 44 px", () => {
    for (const path of components) {
      for (const tag of source(path).matchAll(/<button\b[^>]*?>/gs)) {
        expect(tag[0], `${path}: ${tag[0].replace(/\s+/g, " ").slice(0, 80)}`).toContain(
          "gw-button",
        );
      }
    }
  });

  it("AC-03 the page never forces a width wider than a phone", () => {
    expect(css).not.toMatch(/\b100vw\b/);
    expect(rule(".gw-main")).toMatch(/overflow-wrap:\s*break-word/);
    expect(rule(".gw-table-wrap")).toMatch(/overflow-x:\s*auto/);
  });
});

describe("REQ-023 keyboard operation and focus (NFR-3.3)", () => {
  it("AC-02 no rule removes the focus outline except the programmatic focus of main", () => {
    const removals = [...css.matchAll(/([^{}]+){[^{}]*outline:\s*(?:none|0)\b[^{}]*}/g)].map((m) =>
      m[1]!.trim(),
    );
    expect(removals).toEqual([".gw-main:focus"]);
  });

  it("AC-02 focus is a 2 px solid ring from the focus token with a 2 px gap, also on chip labels", () => {
    expect(rule(":focus-visible")).toMatch(/outline:\s*2px solid var\(--gw-focus\)/);
    expect(rule(":focus-visible")).toMatch(/outline-offset:\s*2px/);
    expect(rule(".gw-chip input:focus-visible + span")).toMatch(
      /outline:\s*2px solid var\(--gw-focus\)/,
    );
  });

  it("AC-02 the skip link is the first thing in the shell and targets the focusable main", () => {
    const shell = source("src/ui/shell/AppShell.tsx");
    expect(shell.indexOf("gw-skip-link")).toBeGreaterThanOrEqual(0);
    expect(shell.indexOf("gw-skip-link")).toBeLessThan(shell.indexOf("<main"));
    expect(shell).toContain('href="#main-content"');
    expect(shell).toContain('id="main-content"');
    expect(shell).toContain("tabIndex={-1}");
  });

  it("AC-02 only the skip-link target is made focusable by hand, and no tab order is forced", () => {
    for (const path of components) {
      const text = source(path);
      const found = [...text.matchAll(/tabIndex=\{([^}]*)\}/g)].map((m) => m[1]);
      for (const value of found) {
        expect(value, `${path} tabIndex`).toBe("-1");
      }
      if (found.length > 0) expect(path).toBe("src/ui/shell/AppShell.tsx");
      expect(text, `${path} autoFocus`).not.toMatch(/\bautoFocus\b/);
    }
  });

  it("AC-02 clicks are attached to buttons and links, never to plain containers", () => {
    for (const path of components) {
      expect(source(path), path).not.toMatch(/<(?:div|span|li|p|section|article)\b[^>]*onClick=/s);
    }
  });

  it("AC-02 confirmation dialogs are real forms with an accessible name", () => {
    for (const path of components) {
      for (const tag of source(path).matchAll(/<form\b[^>]*role="alertdialog"[^>]*>/gs)) {
        expect(tag[0], `${path} alertdialog needs a name`).toMatch(/aria-label(?:ledby)?=/);
      }
    }
  });
});

describe("REQ-023 reduced motion (NFR-3.7)", () => {
  it("AC-04 the reduced-motion rule shortens every animation and transition, with no exception", () => {
    const start = css.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(start).toBeGreaterThanOrEqual(0);
    const block = css.slice(start, css.indexOf("\n}\n", start));
    expect(block).toMatch(/\*,\s*\*::before,\s*\*::after/);
    expect(block).toMatch(/animation-duration:\s*0\.01ms !important/);
    expect(block).toMatch(/animation-iteration-count:\s*1 !important/);
    expect(block).toMatch(/transition-duration:\s*0\.01ms !important/);
    expect(block).toMatch(/scroll-behavior:\s*auto !important/);
  });

  it("AC-04 transitions use only transform and opacity, and nothing loops", () => {
    for (const match of css.matchAll(/transition:\s*([^;]+);/g)) {
      expect(match[1]).toMatch(/^(?:transform|opacity)\b/);
    }
    expect(css).not.toMatch(/transition-property:\s*(?!transform|opacity)/);
    expect(css).not.toMatch(/\binfinite\b/);
  });

  it("AC-04 motion comes from CSS only: no timer or script animation in a component", () => {
    for (const path of components) {
      expect(source(path), path).not.toMatch(
        /setInterval|requestAnimationFrame|\.animate\(|scrollIntoView\([^)]*smooth/,
      );
    }
  });
});

describe("REQ-023 meaning without color and text alternatives (NFR-3.4, NFR-3.5)", () => {
  it("AC-05 bright sunrise colors and trail green are decorative: only a card edge uses them", () => {
    const uses = [...css.matchAll(/([^{}]+){([^{}]*)}/g)]
      .filter(([, , body]) => /var\(--gw-(?:sunrise-(?:pink|orange)|trail-green)\)/.test(body!))
      .map(([, selector]) => selector!.trim());
    expect(uses).toEqual([".gw-trend"]);
    expect(rule(".gw-trend")).toMatch(/border-left:/);
  });

  it("AC-05 selected chips and the current page show a check mark or underline, not only color", () => {
    expect(rule(".gw-chip input:checked + span::before")).toMatch(/content:\s*"\\2713/);
    expect(rule('.gw-nav-link[aria-current="page"]')).toMatch(/text-decoration:\s*underline/);
  });

  it("AC-05 field errors start with the words 'Check this', so they never rely on color", () => {
    expect(rule(".gw-field-error::before")).toMatch(/content:\s*"Check this: "/);
  });

  it("AC-05 every image has an alt prop, every Astro appearance goes through the one component", () => {
    for (const path of components) {
      const text = source(path);
      for (const tag of text.matchAll(/<(?:Image|img)\b[^>]*?\/>/gs)) {
        expect(tag[0], `${path} image alt`).toMatch(/\balt=/);
      }
      if (path !== "src/ui/astro/Astro.tsx") {
        expect(text, `${path} uses /astro/ files directly`).not.toMatch(/["'`]\/astro\//);
      }
    }
    expect(source("src/ui/astro/Astro.tsx")).toMatch(/alt = text\.astro\.alt/);
  });

  it("AC-05 every progress bar has a label or is repeated as printed text beside it", () => {
    for (const path of components) {
      for (const tag of source(path).matchAll(/<progress\b[^>]*?\/?>/gs)) {
        expect(tag[0], `${path} progress`).toMatch(/aria-label=|aria-hidden="true"/);
      }
    }
  });

  it("AC-05 icons are hidden from assistive technology, and the chart is a labelled image", () => {
    expect(source("src/ui/shell/Icon.tsx")).toContain('aria-hidden="true"');
    expect(source("src/ui/charts/BarSeriesChart.tsx")).toMatch(/role="img"\s+aria-label=/);
    // Every value is printed as text above its bar, not only drawn.
    expect(source("src/ui/charts/BarSeriesChart.tsx")).toContain("LabelList");
  });
});

describe("REQ-023 dark mode and the visual system (NFR-3.6, DESIGN.md)", () => {
  const darkAt = css.indexOf("@media (prefers-color-scheme: dark)");
  const darkBlock = css.slice(darkAt, css.indexOf("/* ---------- Base", darkAt));
  const names = (scope: string) => [...scope.matchAll(/--gw-([\w-]+):/g)].map((m) => m[1]!);

  it("AC-01 the dark block sets every mode color and every role that depends on the mode", () => {
    const dark = names(darkBlock);
    for (const name of [
      "surface",
      "surface-container",
      "on-surface",
      "on-surface-muted",
      "outline",
      "focus",
      "graphic",
    ]) {
      expect(dark, `dark --gw-${name}`).toContain(name);
    }
    for (const role of names(css.slice(0, darkAt)).filter((n) => /^button-/.test(n))) {
      expect(dark, `dark --gw-${role}`).toContain(role);
    }
  });

  it("AC-01 the page declares both color schemes, so form controls follow the mode", () => {
    expect(css).toMatch(/color-scheme:\s*light dark/);
    expect(source("src/app/layout.tsx")).toContain('colorScheme: "light dark"');
  });

  it("AC-01 the visual system keeps to the specified shapes: no gradients, glass, glow, or font files", () => {
    expect(css).not.toMatch(/gradient\(|backdrop-filter|filter:|text-shadow|@font-face/);
    for (const match of css.matchAll(/box-shadow:\s*([^;]+);/g)) {
      expect(match[1], "one short, low-opacity shadow").toMatch(/^0 2px 4px rgb\(0 0 0 \/ 0\.2\)$/);
    }
  });

  it("AC-01 placeholders and progress bars are styled from tokens, not browser defaults", () => {
    expect(rule("::placeholder")).toMatch(/color:\s*var\(--gw-on-surface-muted\)/);
    expect(rule("progress::-webkit-progress-value")).toContain("var(--gw-graphic)");
    expect(rule("progress::-moz-progress-bar")).toContain("var(--gw-graphic)");
    expect(rule("progress")).toMatch(/border:\s*2px solid var\(--gw-outline\)/);
  });

  it("AC-01 cards and fields keep the 2 px outline in the mode's outline token", () => {
    for (const selector of [".gw-card", ".gw-message", ".gw-note"]) {
      expect(rule(selector), selector).toMatch(
        /border:\s*2px (?:solid|dashed) var\(--gw-outline\)/,
      );
    }
  });
});

describe("REQ-023 sensitive values stay out of accessible names and URLs (SC-003, SC-012)", () => {
  const sensitive = /\b(?:email|token|secret|password|inviteCode|invite_code|userId|user_id)\b/i;

  it("SC-003 no aria-label, title, or alt text is built from a sensitive value", () => {
    for (const path of components) {
      for (const match of source(path).matchAll(/\b(?:aria-label|title|alt)=\{([^}]*)\}/g)) {
        expect(match[1], `${path}: ${match[0]}`).not.toMatch(sensitive);
      }
    }
  });

  it("SC-012 no link target in a component is built from a sensitive value", () => {
    for (const path of components) {
      for (const match of source(path).matchAll(/\bhref=\{([^}]*)\}/g)) {
        expect(match[1], `${path}: ${match[0]}`).not.toMatch(sensitive);
      }
    }
  });

  it("SC-010 and SC-011 accessible names come from text, not markup, and no props are spread onto elements", () => {
    for (const path of components) {
      const text = source(path);
      expect(text, `${path} markup injection`).not.toMatch(/dangerouslySetInnerHTML/);
      expect(text, `${path} prop spread on a DOM element`).not.toMatch(
        /<(?:a|button|input|img|form)\b[^>]*\{\.\.\./s,
      );
    }
  });
});
