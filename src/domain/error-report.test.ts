import { describe, expect, it } from "vitest";
import {
  buildErrorReport,
  ERROR_CATEGORIES,
  ERROR_TITLES,
  MAX_FRAMES,
  type ErrorCategory,
} from "./error-report";

function errorWithStack(stack: string, name = "Error", message = "boom"): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = stack;
  return error;
}

describe("error report content (SC-007)", () => {
  it("AC-01 never carries the error message, even when it holds personal or health data", () => {
    const secret = "duplicate key (email)=(alice@example.com) distance 21.4 km heart 150";
    const report = buildErrorReport({
      category: "crash",
      error: errorWithStack(
        `Error: ${secret}\n    at save (/var/task/src/server/x.ts:10:5)`,
        "Error",
        secret,
      ),
    });
    expect(JSON.stringify(report)).not.toMatch(/alice|example\.com|21\.4|heart|duplicate/);
  });

  it("keeps only the category, a standard error name, code places, and counts", () => {
    const report = buildErrorReport({
      category: "recap_failed",
      error: errorWithStack(
        "TypeError: x\n    at sendWeeklyRecaps (/var/task/.next/server/chunks/service.ts:88:9)",
        "TypeError",
      ),
      counts: { considered: 12, failed: 2 },
    });
    expect(report).toEqual({
      category: "recap_failed",
      errorType: "TypeError",
      frames: [{ function: "sendWeeklyRecaps", file: "service.ts", line: 88 }],
      counts: { considered: 12, failed: 2 },
    });
  });

  it("reports an unknown error name as a plain Error, so a custom name cannot carry text", () => {
    const report = buildErrorReport({
      category: "crash",
      error: errorWithStack("x", "ValidationError for bob@example.com"),
    });
    expect(report.errorType).toBe("Error");
  });

  it("reports a value that is not an Error without reading it", () => {
    const thrown = { toString: () => "alice@example.com", message: "alice@example.com" };
    const report = buildErrorReport({ category: "crash", error: thrown });
    expect(report).toEqual({ category: "crash", errorType: "UnknownError", frames: [] });
    expect(buildErrorReport({ category: "crash", error: "plain text" }).errorType).toBe(
      "UnknownError",
    );
  });

  it("reports an error with no stack, and a report with no error at all", () => {
    const noStack = new Error("x");
    Object.defineProperty(noStack, "stack", { value: undefined });
    expect(buildErrorReport({ category: "crash", error: noStack })).toEqual({
      category: "crash",
      errorType: "Error",
      frames: [],
    });
    expect(buildErrorReport({ category: "import_failed" })).toEqual({
      category: "import_failed",
      errorType: "UnknownError",
      frames: [],
    });
  });

  it("keeps only the file name of a place, never the directory, query, or hash", () => {
    const report = buildErrorReport({
      category: "crash",
      error: errorWithStack(
        [
          "Error: x",
          "    at run (C:\\Users\\alice\\dev\\app\\src\\server\\run.ts:3:1)",
          "    at load (https://gams.example/_next/static/chunk.js?member=alice@example.com:7:2)",
          "    at async handler (file:///var/task/handler.mjs#frag:9:4)",
        ].join("\n"),
      ),
    });
    expect(report.frames).toEqual([
      { function: "run", file: "run.ts", line: 3 },
      { function: "load", file: "chunk.js", line: 7 },
      { function: "handler", file: "handler.mjs", line: 9 },
    ]);
    expect(JSON.stringify(report)).not.toMatch(/alice|Users|member=|gams\.example/);
  });

  it("replaces a function or file name that is not a plain code name", () => {
    const report = buildErrorReport({
      category: "crash",
      error: errorWithStack(
        [
          "Error: x",
          "    at Object.alice@example.com has 21 km (/src/a b@c.ts:1:1)",
          "    at ok (/src/" + "x".repeat(200) + ".ts:2:1)",
          "    at (/src/none.ts:3:1)",
        ].join("\n"),
      ),
    });
    expect(report.frames[0]).toEqual({ function: "?", file: "a", line: 1 });
    expect(report.frames[1]).toEqual({ function: "ok", file: "?", line: 2 });
    expect(JSON.stringify(report)).not.toMatch(/alice|21 km/);
  });

  it("lists a frame without a function name as anonymous and skips lines that are not frames", () => {
    const report = buildErrorReport({
      category: "crash",
      error: errorWithStack("Error: x\n    at /var/task/index.js:4:2\nnot a frame\n    at native"),
    });
    expect(report.frames).toEqual([{ function: "<anonymous>", file: "index.js", line: 4 }]);
  });

  it("keeps at most the newest 20 places", () => {
    const lines = Array.from({ length: 50 }, (_, i) => `    at f${i} (/s/a.ts:${i + 1}:1)`);
    const report = buildErrorReport({
      category: "crash",
      error: errorWithStack(["Error: x", ...lines].join("\n")),
    });
    expect(report.frames).toHaveLength(MAX_FRAMES);
    expect(report.frames[0]?.function).toBe("f0");
  });

  it("keeps counts only when both are whole non-negative numbers", () => {
    const counts = (considered: unknown, failed: unknown) =>
      buildErrorReport({ category: "recap_failed", counts: { considered, failed } }).counts;
    expect(counts(5, 0)).toEqual({ considered: 5, failed: 0 });
    expect(counts(5, -1)).toBeUndefined();
    expect(counts(5.5, 1)).toBeUndefined();
    expect(counts("5", 1)).toBeUndefined();
    expect(counts(Number.NaN, 1)).toBeUndefined();
    expect(counts(1, undefined)).toBeUndefined();
  });

  it("has fixed wording for every category and no member data in it", () => {
    for (const category of ERROR_CATEGORIES) {
      const title = ERROR_TITLES[category as ErrorCategory];
      expect(title.length).toBeGreaterThan(10);
    }
    expect(Object.keys(ERROR_TITLES).sort()).toEqual([...ERROR_CATEGORIES].sort());
  });
});
