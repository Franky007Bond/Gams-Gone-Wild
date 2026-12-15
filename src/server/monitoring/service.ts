// Application rules for error reporting (REQ-020; FR-13.4-FR-13.6, SC-007). Depends only on the
// monitoring port, never on Sentry or Next.js (DR-2, DR-5). A report goes through the redaction
// rule in `@/domain/error-report` before it reaches the port, so a caller cannot send anything
// else, and a monitoring failure never reaches the member (AC-03).
import { buildErrorReport, type ErrorCategory, type ErrorReportInput } from "@/domain/error-report";
import type { MonitoringAdapter } from "@/server/adapters";

export interface MonitorDeps {
  adapter: Pick<MonitoringAdapter, "report">;
  now: () => number;
}

export interface Monitor {
  /** True when the provider accepted the report. Never throws and never retries. */
  report(input: ErrorReportInput): Promise<boolean>;
}

/**
 * Reports a member's browser can trigger (a crash screen, a file that would not read) are sent at
 * most once a minute per kind from one server instance, so a script calling them in a loop cannot
 * flood the Organizer's inbox. Server-side crashes and recap failures are not throttled: only the
 * server starts them.
 */
export const BROWSER_REPORT_GAP_MS = 60_000;
const BROWSER_TRIGGERED: ReadonlySet<ErrorCategory> = new Set(["client_crash", "import_failed"]);

export function createMonitor(deps: MonitorDeps): Monitor {
  const lastSent = new Map<ErrorCategory, number>();
  return {
    async report(input) {
      try {
        const at = deps.now();
        if (BROWSER_TRIGGERED.has(input.category)) {
          const previous = lastSent.get(input.category);
          if (previous !== undefined && at - previous < BROWSER_REPORT_GAP_MS) return false;
          lastSent.set(input.category, at);
        }
        return await deps.adapter.report(buildErrorReport(input));
      } catch {
        return false;
      }
    },
  };
}
