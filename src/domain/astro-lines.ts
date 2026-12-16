// Astro message library (REQ-017; FR-12.1-FR-12.6; SC-003, SC-010, SC-016). Pure functions: no
// React, Next.js, or vendor imports (DR-2). The runtime source is the `astro_lines` table (AQ-5);
// this file owns what a situation is, which line is chosen, what Quiet Astro changes, and what an
// Organizer may save. Lines are plain text only: nothing here builds markup (SC-010).
import { isUuid } from "./ids.ts";
import { type AstroPose, isAstroPose } from "./astro.ts";

/** FR-12.1: the situations Astro speaks in. The keys are what `astro_lines.situation` stores. */
export const ASTRO_SITUATIONS = [
  "welcome",
  "home",
  "logging",
  "badge",
  "goal",
  "analysis",
  "trend",
  "rest",
  "empty",
  "motivation",
  "countdown",
  "loading",
  "error",
  "not_found",
] as const;
export type AstroSituation = (typeof ASTRO_SITUATIONS)[number];

export function isAstroSituation(value: unknown): value is AstroSituation {
  return typeof value === "string" && (ASTRO_SITUATIONS as readonly string[]).includes(value);
}

/** FR-12.5: at least five lines per situation, and at least ten for these three. */
export const ASTRO_MIN_LINES = 5;
export const ASTRO_MIN_LINES_RICH = 10;
const RICH_SITUATIONS: ReadonlySet<AstroSituation> = new Set(["logging", "badge", "goal"]);

export function minimumLines(situation: AstroSituation): number {
  return RICH_SITUATIONS.has(situation) ? ASTRO_MIN_LINES_RICH : ASTRO_MIN_LINES;
}

/** FR-12.4: how many of the most recently shown lines may not come back. */
export const ASTRO_RECENT_LIMIT = 5;

/**
 * Longest line accepted. PROVISIONAL: the specification gives no limit; this only keeps one
 * request from carrying unbounded text, like the limits for notes and suggestions.
 */
export const ASTRO_LINE_MAX_LENGTH = 200;

export function isAstroLineId(value: unknown): value is string {
  return isUuid(value);
}

/** Row of public.astro_lines. `pose` is null when the line leaves the pose to the screen. */
export interface AstroLineRow {
  id: string;
  situation: AstroSituation;
  body: string;
  pose: AstroPose | null;
  active: boolean;
}

/** One live line as the browser receives it (SC-003): no seed key, no timestamps. */
export interface AstroLineView {
  id: string;
  situation: AstroSituation;
  body: string;
  pose: AstroPose | null;
}

export function toAstroLineView(row: AstroLineRow): AstroLineView {
  return { id: row.id, situation: row.situation, body: row.body, pose: row.pose };
}

// ---------------------------------------------------------------------------------------------
// Selection (FR-12.4)
// ---------------------------------------------------------------------------------------------

/** Ids of the lines shown last for one situation, newest first. */
export type RecentLines = readonly string[];

/**
 * Chooses a random eligible line for the situation that is not among the last five shown for it
 * (FR-12.4). `random` returns a number in [0, 1). With no eligible line, the answer is null and the
 * screen keeps its fixed text.
 *
 * When the situation has too few lines to avoid all five (a library below the FR-12.5 minimum,
 * for example while an Organizer is editing), the most recently shown line is the one that is
 * avoided, so a line never repeats back to back unless it is the only one.
 */
export function pickAstroLine(
  lines: readonly AstroLineView[],
  situation: AstroSituation,
  recent: RecentLines,
  random: () => number,
): AstroLineView | null {
  const eligible = lines.filter((line) => line.situation === situation);
  if (eligible.length === 0) return null;

  const avoid = new Set(recent.slice(0, ASTRO_RECENT_LIMIT));
  let candidates = eligible.filter((line) => !avoid.has(line.id));
  if (candidates.length === 0 && eligible.length > 1) {
    candidates = eligible.filter((line) => line.id !== recent[0]);
  }
  if (candidates.length === 0) candidates = eligible;

  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index] as AstroLineView;
}

/** The new recent list after a line was shown: newest first, no duplicates, at most five. */
export function rememberShown(recent: RecentLines, lineId: string): string[] {
  return [lineId, ...recent.filter((id) => id !== lineId)].slice(0, ASTRO_RECENT_LIMIT);
}

// ---------------------------------------------------------------------------------------------
// Quiet Astro (FR-12.3)
// ---------------------------------------------------------------------------------------------

/**
 * What an Astro moment is for. Errors and confirmations are always shown in full; a celebration is
 * the one Quiet Astro makes small and silent; everything else is a plain message.
 */
export type AstroMomentKind = "message" | "celebration" | "confirmation" | "error";

export type AstroPresentation = "full" | "small" | "hidden";

// Situations whose moments are flavour only: they carry no instruction, so Quiet Astro drops them.
const FLAVOUR_SITUATIONS: ReadonlySet<AstroSituation> = new Set([
  "home",
  "countdown",
  "analysis",
  "trend",
]);

/**
 * FR-12.3: with Quiet Astro on, a celebration becomes small (the pose at small size and the fixed
 * confirmation text, no extra line) and flavour messages disappear. Errors, confirmations, and
 * messages that tell the member what to do next (empty states, motivation, rest) stay as they are.
 */
export function astroPresentation(
  quiet: boolean,
  kind: AstroMomentKind,
  situation: AstroSituation | undefined,
): AstroPresentation {
  if (!quiet) return "full";
  if (kind === "error" || kind === "confirmation") return "full";
  if (kind === "celebration") return "small";
  return situation !== undefined && FLAVOUR_SITUATIONS.has(situation) ? "hidden" : "full";
}

// ---------------------------------------------------------------------------------------------
// Coverage (FR-12.5)
// ---------------------------------------------------------------------------------------------

export interface SituationCoverage {
  situation: AstroSituation;
  live: number;
  minimum: number;
}

/** Live lines per situation against the FR-12.5 minimum, in the order of `ASTRO_SITUATIONS`. */
export function situationCoverage(rows: readonly Pick<AstroLineRow, "situation" | "active">[]) {
  return ASTRO_SITUATIONS.map((situation): SituationCoverage => ({
    situation,
    live: rows.filter((row) => row.active && row.situation === situation).length,
    minimum: minimumLines(situation),
  }));
}

// ---------------------------------------------------------------------------------------------
// Organizer edits (FR-12.6, SC-016)
// ---------------------------------------------------------------------------------------------

export type AstroLineField = "situation" | "body" | "pose";
export type AstroLineErrors = Partial<Record<AstroLineField, string>>;

/** What an Organizer adds or saves for one line. */
export interface AstroLineEntry {
  situation: AstroSituation;
  body: string;
  pose: AstroPose | null;
  active: boolean;
}

export type AstroLineParse =
  { ok: true; value: AstroLineEntry } | { ok: false; errors: AstroLineErrors };

function hasControlCharacter(value: string): boolean {
  return [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/**
 * Validates an Organizer's form. The body is stored as typed (trimmed): it is plain text that every
 * screen renders as text, so markup in it is shown literally and never runs (SC-010). A blank pose
 * means "no pose"; any other value must be one of the twelve pose keys. `active` is true only for
 * the literal value "on" (a checked box), so a missing field never publishes anything.
 */
export function parseAstroLineEntry(raw: {
  situation: unknown;
  body: unknown;
  pose: unknown;
  active: unknown;
}): AstroLineParse {
  const errors: AstroLineErrors = {};
  if (!isAstroSituation(raw.situation)) errors.situation = "invalid";

  const body = typeof raw.body === "string" ? raw.body.trim() : "";
  if (body === "" || body.length > ASTRO_LINE_MAX_LENGTH || hasControlCharacter(body)) {
    errors.body = "invalid";
  }

  const poseText = typeof raw.pose === "string" ? raw.pose : "";
  const pose = poseText === "" ? null : poseText;
  if (pose !== null && !isAstroPose(pose)) errors.pose = "invalid";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      situation: raw.situation as AstroSituation,
      body,
      pose: pose as AstroPose | null,
      active: raw.active === "on",
    },
  };
}

export type AstroLineFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "invalid"; errors: AstroLineErrors }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "unavailable" };

/** One line in the Organizer screen, live or switched off. */
export interface AstroLineAdminView extends AstroLineView {
  active: boolean;
}

export interface AstroAdminOverview {
  lines: AstroLineAdminView[];
  coverage: SituationCoverage[];
}

export function toAstroLineAdminView(row: AstroLineRow): AstroLineAdminView {
  return { ...toAstroLineView(row), active: row.active };
}
