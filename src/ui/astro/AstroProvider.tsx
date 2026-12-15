"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { AstroLineView } from "@/domain/astro-lines";

// What every Astro moment on a signed-in screen needs: the live lines (FR-12.1), the member's
// Quiet Astro setting (FR-12.3), and the random source. The server reads the first two once per
// page in the signed-in layout; with no provider (tests, signed-out screens) there are no lines and
// every moment shows its fixed text.
export interface AstroContextValue {
  lines: readonly AstroLineView[];
  quiet: boolean;
  /** Returns a number in [0, 1). Replaced in tests to make selection deterministic. */
  random: () => number;
}

const AstroContext = createContext<AstroContextValue>({
  lines: [],
  quiet: false,
  random: Math.random,
});

export function AstroProvider({
  lines,
  quiet,
  random = Math.random,
  children,
}: {
  lines: readonly AstroLineView[];
  quiet: boolean;
  random?: () => number;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ lines, quiet, random }), [lines, quiet, random]);
  return <AstroContext.Provider value={value}>{children}</AstroContext.Provider>;
}

export function useAstro(): AstroContextValue {
  return useContext(AstroContext);
}
