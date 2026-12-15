"use client";

import { useState, useSyncExternalStore } from "react";
import {
  astroPresentation,
  type AstroLineView,
  type AstroMomentKind,
  type AstroSituation,
} from "@/domain/astro-lines";
import { Astro } from "./Astro";
import { useAstro } from "./AstroProvider";
import { chooseLine } from "./history";

const nothing = () => () => undefined;
const noLine = (): null => null;

/**
 * Picks one live line for the situation once per mount, in the browser (FR-12.4). The server render
 * and the first client render show the fixed text; the chosen line replaces it right after, so the
 * two never disagree. See `chooseLine` for the no-repeat rule.
 */
function useChosenLine(
  situation: AstroSituation | undefined,
  lines: readonly AstroLineView[],
  random: () => number,
): AstroLineView | null {
  const [owner] = useState(() => ({}));
  return useSyncExternalStore(nothing, () => chooseLine(owner, lines, situation, random), noLine);
}

// An Astro moment: the Astro figure beside a short message (DESIGN.md Components). `message` is
// the fixed text from the text catalogue; it is what shows when there is no live line for the
// situation (and, with `keepMessage`, what stays under the line). The message is rendered as plain text, never as markup (SC-010). Quiet Astro
// (FR-12.3) is applied here, in one place: see `astroPresentation`.
export function AstroMoment({
  message,
  pose,
  situation,
  kind = "message",
  keepMessage = false,
}: {
  message: string;
  pose?: string;
  situation?: AstroSituation;
  kind?: AstroMomentKind;
  /** Keep the fixed text under a live line: for text that tells the member what to do next. */
  keepMessage?: boolean;
}) {
  const { lines, quiet, random } = useAstro();
  const presentation = astroPresentation(quiet, kind, situation);
  const line = useChosenLine(presentation === "full" ? situation : undefined, lines, random);

  if (presentation === "hidden") return null;
  const small = presentation === "small";
  return (
    <section className={`gw-card gw-astro-moment${small ? " gw-astro-moment--quiet" : ""}`}>
      <Astro pose={line?.pose ?? pose} size={small ? "sm" : "md"} />
      {line ? (
        <div>
          <p>{line.body}</p>
          {keepMessage ? <p className="gw-hint">{message}</p> : null}
        </div>
      ) : (
        <p>{message}</p>
      )}
    </section>
  );
}
