"use client";

// Counts one page view each time the signed-in app shows a page (FR-13.1). It sends the event name
// and nothing else: not the address, not the member, not the title (SC-006). It renders nothing,
// sets no cookie and keeps no history, and a failed count is ignored. The path is read only to
// notice that the page changed.
import { usePathname } from "next/navigation";
import { useEffect } from "react";

type Report = (report: { event: "page_view" }) => Promise<void> | void;

export function PageViewTracker({ report }: { report: Report }) {
  const pathname = usePathname();
  useEffect(() => {
    try {
      void Promise.resolve(report({ event: "page_view" })).catch(() => undefined);
    } catch {
      // Counting must never break the page.
    }
  }, [pathname, report]);
  return null;
}
