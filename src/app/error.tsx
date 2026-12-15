"use client";

import Link from "next/link";
import { useEffect } from "react";
import { text } from "@/ui/text";
import { reportBrowserCrashAction } from "./monitoring/actions";

// The crash screen for every route (REQ-020). A crash that began on the server arrives with a
// `digest` and was already reported there by `instrumentation.ts`, so only a crash that began in
// the browser is reported from here. The error itself is never read or sent: the report is the
// category alone (SC-007).
export default function CrashScreen({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (error.digest === undefined) void reportBrowserCrashAction().catch(() => undefined);
  }, [error]);

  const c = text.crash;
  return (
    <main className="gw-public">
      <div className="gw-card">
        <h1>{c.heading}</h1>
        <p role="alert">{c.body}</p>
        <button type="button" className="gw-button gw-button--primary" onClick={reset}>
          {c.retry}
        </button>
        <Link href="/">{c.home}</Link>
      </div>
    </main>
  );
}
