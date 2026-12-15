// Application commands for error reporting (REQ-020). Server-only composition: reads the
// configuration, builds the Sentry adapter once per server instance, and reports through the
// service. Every command returns whether the report was accepted and none ever throws: a missing
// DSN, a refused DSN, or an unreachable Sentry leaves the member's request as it was (AC-03).
// This module imports no database code, so it also loads in `instrumentation.ts`.
import { createSentryMonitoringAdapter } from "@/server/adapters/sentry";
import { createMonitor, type Monitor } from "./service";

let monitor: Monitor | undefined;

function monitorFor(env: Record<string, string | undefined>): Monitor {
  // Cached so the throttle in the service lasts across requests; built only when configured.
  monitor ??= createMonitor({
    adapter: createSentryMonitoringAdapter(env),
    now: () => Date.now(),
  });
  return monitor;
}

async function send(
  input: Parameters<Monitor["report"]>[0],
  env: Record<string, string | undefined>,
): Promise<boolean> {
  try {
    return await monitorFor(env).report(input);
  } catch {
    return false;
  }
}

/** FR-13.4: a crash on the server. Only the error's kind and code places are kept. */
export function reportCrash(
  error: unknown,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  return send({ category: "crash", error }, env);
}

/**
 * FR-13.4: the app crashed in the browser. The browser sends nothing with this: no error text,
 * no address, no digest (SC-007). Throttled, because a visitor can call it.
 */
export function reportBrowserCrash(
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  return send({ category: "client_crash" }, env);
}

/**
 * FR-13.4: a file could not be read on the device. Nothing about the file or the reason reaches
 * the server (SC-005), so the report is the category alone. Throttled, because a member can call it.
 */
export function reportImportFailure(
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  return send({ category: "import_failed" }, env);
}

/** FR-13.6: the weekly recap failed, wholly (with the error) or for some members (with counts). */
export function reportRecapFailure(
  detail: { error?: unknown; counts?: { considered: number; failed: number } } = {},
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  return send({ category: "recap_failed", ...detail }, env);
}

/** Test hook: forgets the cached monitor so the next call reads the environment again. */
export function resetMonitorForTests(): void {
  monitor = undefined;
}
