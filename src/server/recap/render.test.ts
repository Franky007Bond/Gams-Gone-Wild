import { describe, expect, it } from "vitest";
import type { RecapWeek } from "@/domain/recap";
import { escapeHtml, renderRecapEmail } from "./render";

const WEEK: RecapWeek = {
  weekStart: "2026-12-14",
  weekEnd: "2026-12-20",
  totals: { sessions: 3, minutes: 215, distanceKm: 14.5, ascentM: 820 },
  nudge: "steady",
};
const URL = "https://gams.example/unsubscribe?t=abc";

describe("renderRecapEmail (FR-9.3, FR-9.4)", () => {
  it("shows the week in numbers, one Astro line, a nudge, and the unsubscribe link", () => {
    const email = renderRecapEmail({
      week: WEEK,
      astroLine: "Astro is proud of you.",
      unsubscribeUrl: URL,
    });
    for (const part of [email.text, email.html]) {
      expect(part).toContain("3");
      expect(part).toContain("3 h 35 min");
      expect(part).toContain("14.5 km");
      expect(part).toContain("820 m");
      expect(part).toContain("Astro is proud of you.");
      expect(part).toContain("A steady week");
      expect(part).toContain(URL);
    }
    expect(email.html).toContain(`href="${URL}"`);
    expect(email.subject).toBe("Your week with Gams Gone Wild");
  });

  it("falls back to a built-in line when the catalogue has none", () => {
    const email = renderRecapEmail({ week: WEEK, astroLine: null, unsubscribeUrl: URL });
    expect(email.text).toContain("Astro is cheering you on");
  });

  it("uses a different nudge for each kind of week", () => {
    const nudges = (["quiet_week", "first_week", "light", "steady", "strong"] as const).map(
      (nudge) =>
        renderRecapEmail({ week: { ...WEEK, nudge }, astroLine: null, unsubscribeUrl: URL }).text,
    );
    expect(new Set(nudges).size).toBe(5);
  });

  it("escapes editable content so it cannot inject markup", () => {
    const email = renderRecapEmail({
      week: WEEK,
      astroLine: "<script>alert(\"x\")</script> & 'more'",
      unsubscribeUrl: URL,
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;more&#39;",
    );
  });

  it.each([
    "http://example.com/unsubscribe",
    "javascript:alert(1)",
    "https://x.example/a b",
    'https://x.example/"><script>',
    "",
  ])("refuses an unsafe unsubscribe address: %s", (unsubscribeUrl) => {
    expect(() => renderRecapEmail({ week: WEEK, astroLine: null, unsubscribeUrl })).toThrow(
      /https/,
    );
  });

  it("allows a local address for development", () => {
    expect(() =>
      renderRecapEmail({
        week: WEEK,
        astroLine: null,
        unsubscribeUrl: "http://localhost:3000/unsubscribe?t=a",
      }),
    ).not.toThrow();
  });

  it("escapes the five HTML-special characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});
