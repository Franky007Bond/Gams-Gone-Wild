// Application commands for the analysis screen (OD-003). Called by Server Components and Server
// Actions. Each one verifies the member first (SC-001) and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type { AnalysisView } from "@/domain/training";
import { requireMember } from "@/server/access/commands";
import { createAnalysisStore } from "@/server/adapters/supabase-analysis";
import {
  readAnalysis,
  setGroupComparison,
  type AnalysisDeps,
  type SetComparisonResult,
} from "./service";

async function deps(): Promise<AnalysisDeps> {
  const store = await cookies();
  return {
    store: createAnalysisStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    now: () => new Date(),
  };
}

/** For the Progress page. `range` is the untrusted query value. Throws when persistence is down. */
export async function readOwnAnalysis(range: unknown): Promise<AnalysisView> {
  const member = await requireMember();
  return readAnalysis(await deps(), member, range);
}

/** FR-4.12: the comparison switch on the Progress page. Reads only the one named field. */
export async function submitGroupComparison(formData: FormData): Promise<SetComparisonResult> {
  const member = await requireMember();
  try {
    return await setGroupComparison(await deps(), member, formData.get("groupComparison"));
  } catch {
    return { status: "unavailable" };
  }
}
