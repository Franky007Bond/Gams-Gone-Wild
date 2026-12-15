import { expect, test } from "@playwright/test";

test.describe("phone viewport", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("AC-01 phone shows the bottom bar with a prominent Log action in thumb reach", async ({
    page,
  }) => {
    await page.goto("/");
    const bar = page.locator('nav[data-nav="phone"]');
    await expect(bar).toBeVisible();
    await expect(page.locator('nav[data-nav="desktop"]')).toBeHidden();

    const links = bar.getByRole("link");
    await expect(links).toHaveText(["Home", "Progress", "Log", "Motivation", "More"]);

    const log = bar.getByRole("link", { name: "Log activity" });
    const box = (await log.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // Horizontally centred, in the bottom fifth of the screen.
    expect(Math.abs(box.x + box.width / 2 - 390 / 2)).toBeLessThan(4);
    expect(box.y).toBeGreaterThan(844 * 0.8);

    for (const link of await links.all()) {
      const b = (await link.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("AC-01 the page does not scroll sideways on a phone", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("AC-01 the More page lists the phone-only entries", async ({ page }) => {
    await page.goto("/more");
    await expect(page.getByRole("heading", { level: 1, name: "More" })).toBeVisible();
    await expect(page.locator("main").getByRole("link")).toHaveText([
      "Feed",
      "Resources",
      "Profile",
      "Settings",
    ]);
  });
});

test.describe("desktop viewport", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("AC-02 desktop shows the sidebar with Log activity on top and no bottom bar", async ({
    page,
  }) => {
    await page.goto("/");
    const sidebar = page.locator('nav[data-nav="desktop"]');
    await expect(sidebar).toBeVisible();
    await expect(page.locator('nav[data-nav="phone"]')).toBeHidden();

    const log = sidebar.getByRole("link", { name: "Log activity" });
    await expect(log).toBeVisible();
    const logBox = (await log.boundingBox())!;
    const homeBox = (await sidebar
      .getByRole("link", { name: "Home", exact: true })
      .last()
      .boundingBox())!;
    expect(logBox.y).toBeLessThan(homeBox.y);
    expect(logBox.height).toBeGreaterThanOrEqual(48);

    await expect(sidebar.getByRole("listitem")).toHaveText([
      "Home",
      "Feed",
      "Progress",
      "Motivation",
      "Resources",
      "Profile",
      "Settings",
    ]);
  });

  test("AC-02 content sits beside the sidebar instead of stretching under it", async ({ page }) => {
    await page.goto("/");
    const sidebarBox = (await page.locator('nav[data-nav="desktop"]').boundingBox())!;
    const mainBox = (await page.getByRole("main").boundingBox())!;
    expect(mainBox.x).toBeGreaterThanOrEqual(sidebarBox.x + sidebarBox.width - 1);
  });

  test("AC-02 keyboard users reach the skip link first and can operate the sidebar", async ({
    page,
  }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator('nav[data-nav="desktop"]').getByRole("link").first()).toBeFocused();
  });
});

test.describe("install and PWA boundary", () => {
  test("AC-03 serves a manifest with installable icons", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBeTruthy();
    const response = await request.get(href!);
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(manifest.display).toBe("standalone");
    for (const icon of manifest.icons) {
      expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
    }
  });

  test("AC-03 registers no service worker and requests no notification permission", async ({
    page,
  }) => {
    await page.goto("/");
    // "load" is enough: a worker would be registered by scripts that ran during load.
    // "networkidle" never settles while Next prefetches the nav targets.
    await page.waitForLoadState("load");
    const state = await page.evaluate(async () => ({
      workers: (await navigator.serviceWorker.getRegistrations()).length,
      permission: typeof Notification === "undefined" ? "unsupported" : Notification.permission,
      caches: (await caches.keys()).length,
    }));
    expect(state.workers).toBe(0);
    expect(state.permission).not.toBe("granted");
    expect(state.caches).toBe(0);
  });

  test("AC-04 the Astro artwork loads and has a text alternative", async ({ page }) => {
    await page.goto("/");
    const astro = page.getByRole("img", { name: "Astro, the group mascot" });
    await expect(astro).toBeVisible();
    await expect
      .poll(() => astro.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
  });
});
