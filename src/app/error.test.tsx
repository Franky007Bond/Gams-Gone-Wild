// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const reportBrowserCrashAction = vi.hoisted(() => vi.fn(async () => undefined));
const reportCrash = vi.hoisted(() => vi.fn(async () => true));

vi.mock("./monitoring/actions", () => ({ reportBrowserCrashAction }));
vi.mock("@/server/monitoring/commands", () => ({ reportCrash }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

import CrashScreen from "./error";
import GlobalCrashScreen from "./global-error";
import { onRequestError } from "../instrumentation";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SECRET = "alice@example.com ran 21.4 km";

describe("crash screens (REQ-020, FR-13.4)", () => {
  it("AC-03 shows a friendly message with no error text, and offers a retry and a way home", () => {
    const reset = vi.fn();
    render(<CrashScreen error={new Error(SECRET)} reset={reset} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Astro hit a rough patch");
    expect(screen.getByRole("alert")).toHaveTextContent("Your saved activities are safe");
    expect(document.body.textContent).not.toMatch(/alice|21\.4/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Go to the start page" })).toHaveAttribute("href", "/");
  });

  it("AC-01 reports a crash that began in the browser with no argument at all", async () => {
    render(<CrashScreen error={new Error(SECRET)} reset={vi.fn()} />);
    await waitFor(() => expect(reportBrowserCrashAction).toHaveBeenCalledTimes(1));
    expect(reportBrowserCrashAction).toHaveBeenCalledWith();
  });

  it("does not report again a crash the server already reported (it carries a digest)", () => {
    const error = Object.assign(new Error(SECRET), { digest: "1234567" });
    render(<CrashScreen error={error} reset={vi.fn()} />);
    expect(reportBrowserCrashAction).not.toHaveBeenCalled();
  });

  it("AC-03 keeps the screen safe when the report cannot be sent", async () => {
    reportBrowserCrashAction.mockRejectedValueOnce(new Error("offline"));
    render(<CrashScreen error={new Error("x")} reset={vi.fn()} />);
    await waitFor(() => expect(reportBrowserCrashAction).toHaveBeenCalled());
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("the root crash screen brings its own document and reports the same way", async () => {
    const reset = vi.fn();
    render(<GlobalCrashScreen error={new Error(SECRET)} reset={reset} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Astro hit a rough patch");
    expect(document.body.textContent).not.toMatch(/alice|21\.4/);
    await waitFor(() => expect(reportBrowserCrashAction).toHaveBeenCalledWith());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Go to the start page" })).toHaveAttribute("href", "/");
  });

  it("the root crash screen does not report a server crash a second time", () => {
    const error = Object.assign(new Error("x"), { digest: "abc" });
    render(<GlobalCrashScreen error={error} reset={vi.fn()} />);
    expect(reportBrowserCrashAction).not.toHaveBeenCalled();
  });
});

describe("server crash hook (REQ-020)", () => {
  it("AC-01 hands on the error only, never the request or the route context", async () => {
    const error = new Error(SECRET);
    await onRequestError(
      error,
      { path: "/organizer/members?token=abc", method: "GET", headers: { cookie: "sb=secret" } },
      {
        routerKind: "App Router",
        routePath: "/organizer/members",
        routeType: "render",
        renderSource: "server-rendering",
        revalidateReason: undefined,
      },
    );
    expect(reportCrash).toHaveBeenCalledTimes(1);
    expect(reportCrash).toHaveBeenCalledWith(error);
  });
});
