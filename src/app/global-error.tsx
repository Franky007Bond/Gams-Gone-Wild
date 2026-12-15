"use client";

import Link from "next/link";
import { useEffect } from "react";
import { text } from "@/ui/text";
import "./globals.css";
import { reportBrowserCrashAction } from "./monitoring/actions";

// The crash screen for a crash in the root layout (REQ-020). It replaces the layout, so it brings
// its own document. Same rule as `error.tsx`: a server-side crash was reported by
// `instrumentation.ts`, and the error is never read or sent (SC-007).
export default function GlobalCrashScreen({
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
    <html lang="en">
      <body>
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
      </body>
    </html>
  );
}
