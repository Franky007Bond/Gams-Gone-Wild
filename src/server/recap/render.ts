// Renders the weekly recap email (REQ-021; FR-9.3, FR-9.4; SC-005, SC-006). Pure: it can only print
// what it is handed, and everything printed into the HTML is escaped, including the Astro line
// (editable content) and the unsubscribe address.
import type { RecapWeek } from "@/domain/recap";
import { formatKm, formatMeters, formatMinutes, formatWeekStart } from "@/ui/format";
import { text } from "@/ui/text";

export interface RecapInput {
  week: RecapWeek;
  /** One Astro line for this email, or null when the catalogue has none (FR-9.3). */
  astroLine: string | null;
  /** The member's own unsubscribe address (FR-9.4). Must be https, or local for development. */
  unsubscribeUrl: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const SAFE_URL = /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/)[^\s<>"']+$/;

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** FR-9.3, FR-9.4: refuses to render without a safe unsubscribe address (SC-017). */
export function renderRecapEmail(input: RecapInput): RenderedEmail {
  if (!SAFE_URL.test(input.unsubscribeUrl)) {
    throw new Error("the unsubscribe address must be an https address");
  }
  const { week } = input;
  const r = text.recap;
  const period = r.weekOf(formatWeekStart(week.weekStart), formatWeekStart(week.weekEnd));
  const numbers: [string, string][] = [
    [r.sessions, String(week.totals.sessions)],
    [r.time, formatMinutes(week.totals.minutes)],
    [r.distance, formatKm(week.totals.distanceKm)],
    [r.ascent, formatMeters(week.totals.ascentM)],
  ];
  const astro = input.astroLine ?? r.astroFallback;
  const nudge = r.nudges[week.nudge];

  const plain = [
    r.heading,
    period,
    "",
    ...numbers.map(([label, value]) => `${label}: ${value}`),
    "",
    `${r.astroLabel}: ${astro}`,
    "",
    `${r.nudgeLabel}: ${nudge}`,
    "",
    "--",
    r.footer,
    `${r.unsubscribeIntro} ${r.unsubscribeLink}: ${input.unsubscribeUrl}`,
  ].join("\n");

  const rows = numbers
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 16px 4px 0">${escapeHtml(label)}</td><td style="padding:4px 0"><strong>${escapeHtml(value)}</strong></td></tr>`,
    )
    .join("");
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;color:#1a1a1a;line-height:1.5">',
    `<h1 style="font-size:20px;margin:0 0 4px">${escapeHtml(r.heading)}</h1>`,
    `<p style="margin:0 0 16px;color:#555">${escapeHtml(period)}</p>`,
    `<table role="presentation" style="border-collapse:collapse;margin:0 0 16px">${rows}</table>`,
    `<p style="margin:0 0 12px"><strong>${escapeHtml(r.astroLabel)}</strong><br>${escapeHtml(astro)}</p>`,
    `<p style="margin:0 0 16px"><strong>${escapeHtml(r.nudgeLabel)}</strong><br>${escapeHtml(nudge)}</p>`,
    '<hr style="border:0;border-top:1px solid #ddd;margin:16px 0">',
    `<p style="font-size:13px;color:#555;margin:0">${escapeHtml(r.footer)}<br>${escapeHtml(r.unsubscribeIntro)} <a href="${escapeHtml(input.unsubscribeUrl)}">${escapeHtml(r.unsubscribeLink)}</a></p>`,
    "</div>",
  ].join("");

  return { subject: r.subject, text: plain, html };
}
