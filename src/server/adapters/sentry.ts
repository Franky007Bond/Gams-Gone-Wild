// Sentry error-monitoring adapter (REQ-020; SC-004, SC-007, SC-015). Server-only: the DSN never
// leaves the server. It sends one event through Sentry's HTTP ingest endpoint instead of the
// vendor SDK. An SDK collects request data, cookies, and breadcrumbs on its own and has to be
// switched off item by item; here the payload below is the whole of what is sent, so the
// redaction rule can be checked by reading one function (AC-01).
//
// Data region: the DSN host must be in Sentry's EU region (`de.sentry.io`). A DSN anywhere else is
// refused, so a mistyped or US project cannot receive a report (SC-015). The alert email to the
// Organizer is a Sentry alert rule on the project (FR-13.6); this adapter sends every report at
// level `error` so that rule matches all of them.
import { ERROR_TITLES, type ErrorReport } from "@/domain/error-report";
import type { MonitoringAdapter } from "./index";

export interface SentryDsn {
  publicKey: string;
  host: string;
  projectId: string;
}

/** Accepts only `https://<key>@<host>.de.sentry.io/<project>`; anything else is not used. */
export function parseSentryDsn(value: string): SentryDsn | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const projectId = url.pathname.replace(/^\/+/, "");
  const euHost = url.hostname === "de.sentry.io" || url.hostname.endsWith(".de.sentry.io");
  if (
    url.protocol !== "https:" ||
    !euHost ||
    url.port !== "" ||
    url.username === "" ||
    !/^\d{1,20}$/.test(projectId)
  ) {
    return null;
  }
  return { publicKey: url.username, host: url.hostname, projectId };
}

/** The slice of `fetch` this adapter uses, so tests need no network. */
export type SendRequest = (
  url: string,
  init: {
    method: "POST";
    headers: Record<string, string>;
    body: string;
    redirect: "error";
    signal: AbortSignal;
  },
) => Promise<{ ok: boolean }>;

export interface SentryConfig {
  dsn: string;
  send: SendRequest;
  now: () => Date;
  newId: () => string;
  /** The deployment, for example `production` or `preview`. */
  environment: string;
  /** Longest wait for the provider; a slow Sentry must not hold up a member's request. */
  timeoutMs: number;
}

export const SENTRY_TIMEOUT_MS = 3000;

/** The one event shape this adapter sends. Nothing is added from the request or the process. */
function toEvent(report: ErrorReport, config: SentryConfig, eventId: string) {
  // Sentry wants the oldest call first; the report lists the newest first.
  const frames = [...report.frames].reverse().map((frame) => ({
    function: frame.function,
    filename: frame.file,
    lineno: frame.line,
  }));
  return {
    event_id: eventId,
    timestamp: config.now().getTime() / 1000,
    platform: "node",
    level: "error",
    environment: config.environment,
    tags: { category: report.category },
    ...(report.counts ? { extra: report.counts } : {}),
    // Without code places there is nothing to group by, so each category is one issue.
    ...(frames.length === 0 ? { fingerprint: [report.category] } : {}),
    exception: {
      values: [
        {
          type: report.errorType,
          value: ERROR_TITLES[report.category],
          ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
        },
      ],
    },
  };
}

export function createMonitoringAdapter(config: SentryConfig): MonitoringAdapter {
  const dsn = parseSentryDsn(config.dsn);
  if (dsn === null) {
    throw new Error("SENTRY_DSN must be an https address in Sentry's EU region (de.sentry.io)");
  }
  const url = `https://${dsn.host}/api/${dsn.projectId}/envelope/`;
  return {
    kind: "monitoring",
    async report(report) {
      try {
        const eventId = config.newId();
        const body = [
          JSON.stringify({
            event_id: eventId,
            sent_at: config.now().toISOString(),
            dsn: config.dsn,
          }),
          JSON.stringify({ type: "event" }),
          JSON.stringify(toEvent(report, config, eventId)),
        ].join("\n");
        const response = await config.send(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-sentry-envelope",
            "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${dsn.publicKey}`,
          },
          body,
          redirect: "error",
          signal: AbortSignal.timeout(config.timeoutMs),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}

/** Reads server configuration. Throws, so a misconfigured server is noticed (SC-004). */
export function createSentryMonitoringAdapter(
  env: Record<string, string | undefined> = process.env,
): MonitoringAdapter {
  const dsn = env.SENTRY_DSN;
  if (!dsn) throw new Error("SENTRY_DSN must be set on the server");
  return createMonitoringAdapter({
    dsn,
    send: (url, init) => fetch(url, init),
    now: () => new Date(),
    newId: () => crypto.randomUUID().replaceAll("-", ""),
    environment: env.VERCEL_ENV ?? "development",
    timeoutMs: SENTRY_TIMEOUT_MS,
  });
}
