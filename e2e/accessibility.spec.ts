import { expect, test } from "@playwright/test";

// REQ-023: the accessibility rules checked in a real browser. tests/accessibility-*.test.ts checks
// the same rules from the stylesheet and the source; this file checks what the browser computes.
// Test names carry the acceptance criterion they cover.

const PAGES = ["/", "/more"];

test.describe("AC-01 light and dark modes", () => {
  test("AC-01 light mode uses the dawn surface and alpine text", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const body = await page.evaluate(() => {
      const style = getComputedStyle(document.body);
      return { background: style.backgroundColor, color: style.color };
    });
    expect(body.background).toBe("rgb(255, 248, 242)");
    expect(body.color).toBe("rgb(23, 52, 59)");
  });

  test("AC-01 dark mode uses the alpine dark surface and warm text, and the focus ring turns white", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    const body = await page.evaluate(() => {
      const style = getComputedStyle(document.body);
      return { background: style.backgroundColor, color: style.color };
    });
    expect(body.background).toBe("rgb(12, 37, 45)");
    expect(body.color).toBe("rgb(247, 237, 229)");
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineColor);
    expect(ring).toBe("rgb(255, 255, 255)");
  });
});

test.describe("AC-02 keyboard operation (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const path of PAGES) {
    test(`AC-02 ${path}: every focus stop shows a 2 px solid ring with a 2 px gap`, async ({
      page,
    }) => {
      await page.goto(path);
      const seen = new Set<string>();
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          if (!el || el === document.body) return null;
          // Elements are told apart by a marker, not by href or text: two links can share both.
          const revisit = el.hasAttribute("data-focus-seen");
          el.setAttribute("data-focus-seen", "");
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          return {
            id: `${el.tagName}:${el.getAttribute("href") ?? el.textContent?.trim().slice(0, 20)}`,
            revisit,
            style: style.outlineStyle,
            width: style.outlineWidth,
            offset: style.outlineOffset,
            visible: box.width > 0 && box.height > 0,
          };
        });
        if (!stop || stop.revisit) break;
        seen.add(`${i}:${stop.id}`);
        expect(stop.visible, `${stop.id} is visible when focused`).toBe(true);
        expect(stop.style, `${stop.id} outline style`).toBe("solid");
        expect(stop.width, `${stop.id} outline width`).toBe("2px");
        expect(stop.offset, `${stop.id} outline offset`).toBe("2px");
      }
      expect(seen.size).toBeGreaterThan(3);
    });
  }

  test("AC-02 Enter on the skip link moves focus to the main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();
  });
});

test.describe("AC-03 phone viewport", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  for (const path of PAGES) {
    test(`AC-03 ${path}: buttons, navigation links, and fields are at least 44 px`, async ({
      page,
    }) => {
      await page.goto(path);
      const small = await page.evaluate(() => {
        const selector = 'button, summary, nav a, .gw-button, input:not([type="hidden"]), select';
        return [...document.querySelectorAll<HTMLElement>(selector)]
          .map((el) => ({ el, box: el.getBoundingClientRect() }))
          .filter(({ el, box }) => box.width > 0 && getComputedStyle(el).visibility !== "hidden")
          .filter(({ box }) => box.height < 44 || box.width < 44)
          .map(
            ({ el, box }) => `${el.tagName} ${el.textContent?.trim()} ${box.width}x${box.height}`,
          );
      });
      expect(small).toEqual([]);
    });

    test(`AC-03 ${path}: nothing scrolls sideways`, async ({ page }) => {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("AC-03 the Log action stays at the bottom of the screen after scrolling", async ({
    page,
  }) => {
    await page.goto("/");
    await page.mouse.wheel(0, 2000);
    const log = page.locator('nav[data-nav="phone"]').getByRole("link", { name: "Log activity" });
    const box = (await log.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    expect(box.y).toBeGreaterThan(844 * 0.8);
  });
});

test.describe("AC-04 reduced motion", () => {
  test("AC-04 with reduce-motion on, transitions and animations take no time", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const longest = await page.evaluate(() => {
      const seconds = (value: string) =>
        Math.max(...value.split(",").map((part) => parseFloat(part) || 0));
      return Math.max(
        ...[...document.querySelectorAll<HTMLElement>("body *")].map((el) => {
          const style = getComputedStyle(el);
          return Math.max(seconds(style.transitionDuration), seconds(style.animationDuration));
        }),
      );
    });
    expect(longest).toBeLessThanOrEqual(0.001);
  });

  test("AC-04 with reduce-motion off, the button press transition is the specified 120 ms", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const duration = await page
      .locator(".gw-button")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(duration).toBe("0.12s");
  });
});

test.describe("AC-05 text alternatives and meaning without color", () => {
  for (const path of PAGES) {
    test(`AC-05 ${path}: images have alt text, icons are hidden, charts and bars are labelled`, async ({
      page,
    }) => {
      await page.goto(path);
      const problems = await page.evaluate(() => {
        const found: string[] = [];
        for (const img of document.querySelectorAll("img")) {
          if (!img.hasAttribute("alt")) found.push(`img without alt: ${img.src}`);
        }
        for (const svg of document.querySelectorAll("svg")) {
          if (svg.getAttribute("aria-hidden") !== "true" && !svg.getAttribute("aria-label")) {
            found.push("svg that is neither hidden nor labelled");
          }
        }
        for (const bar of document.querySelectorAll("progress")) {
          if (!bar.getAttribute("aria-label") && bar.getAttribute("aria-hidden") !== "true") {
            found.push("progress without a label");
          }
        }
        return found;
      });
      expect(problems).toEqual([]);
    });
  }

  test("AC-05 the current page is marked by an underline as well as aria-current", async ({
    page,
  }) => {
    await page.goto("/");
    const current = page.locator('nav[data-nav="phone"] a[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveCSS("text-decoration-line", "underline");
  });
});
