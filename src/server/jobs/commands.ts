// Application commands for the scheduled jobs (REQ-022; SC-004, SC-007, SC-014). Server-only
// composition behind the two cron Route Handlers. Each command checks the trigger first and
// touches nothing else until it passes. Results hold counts and fixed words only: no member data,
// no secret, no provider text. The request is never logged.
import { createKeepAliveStore } from "@/server/adapters/supabase-keepalive";
import { reportCrash } from "@/server/monitoring/commands";
import { runWeeklyRecap } from "@/server/recap/commands";
import { isAuthorizedCronRequest } from "./auth";
import { runKeepAlive } from "./keep-alive";

export interface JobResult {
  status: 200 | 401 | 500;
  body: Record<string, boolean | number | string>;
}

type Env = Record<string, string | undefined>;

// The same answer for every refusal (missing, malformed, wrong, or no secret configured), so a
// caller learns nothing about which part failed (SC-014).
const REFUSED: JobResult = { status: 401, body: { ok: false, error: "unauthorized" } };

/** FR-9.3, SC-014: sends the weekly recap when the trigger is valid. Failures are reported inside. */
export async function handleWeeklyRecapRequest(
  authorization: string | null,
  env: Env = process.env,
): Promise<JobResult> {
  if (!isAuthorizedCronRequest(authorization, env.CRON_SECRET)) return REFUSED;
  try {
    const run = await runWeeklyRecap(env);
    return { status: 200, body: { ok: true, ...run } };
  } catch {
    // runWeeklyRecap already sent the redacted report (FR-13.6); no retry (SC-014).
    return { status: 500, body: { ok: false, error: "failed" } };
  }
}

/** SC-014: one read-only database call when the trigger is valid. A failure is reported, not retried. */
export async function handleKeepAliveRequest(
  authorization: string | null,
  env: Env = process.env,
): Promise<JobResult> {
  if (!isAuthorizedCronRequest(authorization, env.CRON_SECRET)) return REFUSED;
  try {
    if (await runKeepAlive(createKeepAliveStore())) return { status: 200, body: { ok: true } };
    await reportCrash(new Error("keep-alive failed"), env);
  } catch (error) {
    // The adapter could not even be built (missing configuration).
    await reportCrash(error, env);
  }
  return { status: 500, body: { ok: false, error: "failed" } };
}
