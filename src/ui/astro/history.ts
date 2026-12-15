// The last five lines Astro showed in each situation (FR-12.4), kept in memory for this browser
// tab. It lives as long as the page does, so it survives moving between screens (they are client
// navigations) and starts empty after a full reload. Nothing is written to cookies or browser
// storage (SC-004, REQ-024), and only line ids are held: no text, no member, no setting.
import {
  pickAstroLine,
  rememberShown,
  type AstroLineView,
  type AstroSituation,
} from "@/domain/astro-lines";

const recent = new Map<AstroSituation, string[]>();

/** Ids shown last for the situation, newest first. */
export function readRecentLines(situation: AstroSituation): string[] {
  return [...(recent.get(situation) ?? [])];
}

/** Records that a line was shown for the situation. */
export function recordShownLine(situation: AstroSituation, lineId: string): void {
  recent.set(situation, rememberShown(recent.get(situation) ?? [], lineId));
}

/** Test hook: forgets everything. */
export function resetRecentLines(): void {
  recent.clear();
}

interface Choice {
  lines: readonly AstroLineView[];
  situation: AstroSituation | undefined;
  line: AstroLineView | null;
}

// One remembered choice per mounted moment, so React can read it as often as it likes without the
// moment changing its mind. A new set of lines or a new situation chooses again.
const choices = new WeakMap<object, Choice>();

/**
 * The line a mounted moment shows, chosen once (FR-12.4): random, not among the last five shown for
 * the situation, and recorded as shown so a second moment on the same page differs from it.
 */
export function chooseLine(
  owner: object,
  lines: readonly AstroLineView[],
  situation: AstroSituation | undefined,
  random: () => number,
): AstroLineView | null {
  const known = choices.get(owner);
  if (known && known.lines === lines && known.situation === situation) return known.line;
  const line = situation
    ? pickAstroLine(lines, situation, readRecentLines(situation), random)
    : null;
  if (situation && line) recordShownLine(situation, line.id);
  choices.set(owner, { lines, situation, line });
  return line;
}
