// Application commands for the weekly recap (REQ-021). Server-only composition: reads the
// configuration, builds the adapters, and calls the service. No member input is read here except
// the unsubscribe token, which is verified before anything changes (SC-002).
import { reportRecapFailure } from "@/server/monitoring/commands";
import { createResendEmailAdapter } from "@/server/adapters/resend";
import { createRecapStore } from "@/server/adapters/supabase-recap";
import {
  sendWeeklyRecaps,
  unsubscribeByToken,
  type RecapDeps,
  type RecapRun,
  type UnsubscribeResult,
} from "./service";

function siteUrl(env: Record<string, string | undefined>): string {
  const value = env.SITE_URL;
  if (!value) throw new Error("SITE_URL must be set on the server");
  return value.replace(/\/+$/, "");
}

/**
 * FR-9.3: sends this week's recap to every opted-in member. Called by the protected scheduled
 * handler that REQ-022 adds, which also owns the trigger check and the sent record. A failed run,
 * or one where some emails were not accepted, is reported to monitoring here (REQ-020), so the
 * handler needs no report of its own. Returns counts only; throws when the run cannot start.
 */
export async function runWeeklyRecap(
  overrides: Partial<Pick<RecapDeps, "idempotencyKey">> = {},
  env: Record<string, string | undefined> = process.env,
): Promise<RecapRun> {
  let run: RecapRun;
  try {
    run = await sendWeeklyRecaps({
      store: createRecapStore(),
      email: createResendEmailAdapter(env),
      now: () => new Date(),
      random: Math.random,
      siteUrl: siteUrl(env),
      unsubscribeSecret: env.UNSUBSCRIBE_SECRET,
      pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      ...overrides,
    });
  } catch (error) {
    // The run could not start or the member list could not be read (FR-13.6).
    await reportRecapFailure({ error }, env);
    throw error;
  }
  // Some members' emails were not accepted: report the counts, nothing about who (SC-007).
  if (run.failed > 0) {
    await reportRecapFailure({ counts: { considered: run.considered, failed: run.failed } }, env);
  }
  return run;
}

/** FR-9.4, AC-03: the unsubscribe page's one action. Needs no session: the token is the proof. */
export async function unsubscribeWithToken(
  token: unknown,
  env: Record<string, string | undefined> = process.env,
): Promise<UnsubscribeResult> {
  try {
    return await unsubscribeByToken(
      { store: createRecapStore(), unsubscribeSecret: env.UNSUBSCRIBE_SECRET },
      token,
    );
  } catch {
    return { status: "unavailable" };
  }
}
