// What an error report may contain (REQ-020; FR-13.4-FR-13.6, SC-007). Pure and vendor-free: the
// Sentry adapter turns this shape into a provider payload and adds nothing to it.
//
// The rule is an allowlist, not a scrubber. A report is a fixed category, the kind of error, the
// code locations it passed through, and at most two counts. The error message is never kept,
// because messages are where training values, names, and email addresses end up (a database error
// quotes the row it refused). No request path, header, cookie, member id, or file name is kept
// either. Which anonymous identifier is permitted is not decided by the specification, so none is
// sent.

export const ERROR_CATEGORIES = ["crash", "client_crash", "import_failed", "recap_failed"] as const;
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

/** Fixed wording shown in the monitoring tool and in the alert email. Never built from input. */
export const ERROR_TITLES: Record<ErrorCategory, string> = {
  crash: "The app crashed on the server",
  client_crash: "The app crashed in the browser",
  import_failed: "A file could not be imported",
  recap_failed: "The weekly recap did not reach every member",
};

/** One place in the code: a function name and a file name without its directory. */
export interface ReportFrame {
  function: string;
  file: string;
  line: number;
}

export interface ReportCounts {
  considered: number;
  failed: number;
}

export interface ErrorReport {
  category: ErrorCategory;
  /** A standard JavaScript error name, or `Error`. */
  errorType: string;
  /** Newest first, as the runtime lists them. */
  frames: ReportFrame[];
  counts?: ReportCounts;
}

export interface ErrorReportInput {
  category: ErrorCategory;
  error?: unknown;
  counts?: { considered: unknown; failed: unknown };
}

export const MAX_FRAMES = 20;

const STANDARD_ERRORS = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "EvalError",
  "URIError",
  "AggregateError",
]);

// Letters, digits, and a few code-name characters. Anything else (spaces, `@`, `:`, quotes)
// could be text from outside the code, so the whole name is replaced.
const SAFE_NAME = /^[A-Za-z0-9_$.<>-]{1,80}$/;
const SAFE_FILE = /^[A-Za-z0-9_.-]{1,80}$/;
const FRAME_WITH_NAME = /^\s*at (?:async )?(.+?) \((.+):(\d+):\d+\)\s*$/;
const FRAME_BARE = /^\s*at (?:async )?(.+):(\d+):\d+\s*$/;

function errorType(error: unknown): string {
  if (error instanceof Error) return STANDARD_ERRORS.has(error.name) ? error.name : "Error";
  return "UnknownError";
}

function fileName(path: string): string {
  // `split` always returns at least one part, so both reads below are defined.
  const last = path.split(/[\\/]/).pop() as string;
  const name = last.split(/[?#\s]/)[0] as string;
  return SAFE_FILE.test(name) ? name : "?";
}

function parseFrame(line: string): ReportFrame | null {
  const named = FRAME_WITH_NAME.exec(line);
  if (named) {
    const [, name = "", path = "", row = "0"] = named;
    return {
      function: SAFE_NAME.test(name) ? name : "?",
      file: fileName(path),
      line: Number(row),
    };
  }
  const bare = FRAME_BARE.exec(line);
  if (bare) {
    const [, path = "", row = "0"] = bare;
    return { function: "<anonymous>", file: fileName(path), line: Number(row) };
  }
  return null;
}

function frames(error: unknown): ReportFrame[] {
  if (!(error instanceof Error) || typeof error.stack !== "string") return [];
  return error.stack
    .split("\n")
    .map(parseFrame)
    .filter((frame): frame is ReportFrame => frame !== null)
    .slice(0, MAX_FRAMES);
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** Builds the only shape that may leave the server for the monitoring tool (SC-007, AC-01). */
export function buildErrorReport(input: ErrorReportInput): ErrorReport {
  const report: ErrorReport = {
    category: input.category,
    errorType: errorType(input.error),
    frames: frames(input.error),
  };
  const considered = count(input.counts?.considered);
  const failed = count(input.counts?.failed);
  if (considered !== null && failed !== null) report.counts = { considered, failed };
  return report;
}
