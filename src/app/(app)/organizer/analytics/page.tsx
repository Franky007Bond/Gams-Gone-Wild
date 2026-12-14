import Link from "next/link";
import { readUsageAnalyticsView } from "@/server/analytics/commands";
import { UsageTable } from "@/ui/organizer/UsageTable";
import { text } from "@/ui/text";

export const metadata = { title: text.usageAnalytics.title };

// Organizer-only (FR-10.7). The role is read on the server and only event totals are fetched; a
// Member gets no figures at all (SC-001, SC-006).
export default async function UsageAnalyticsPage() {
  const result = await readUsageAnalyticsView();
  const t = text.usageAnalytics;
  const back = (
    <Link href="/organizer" className="gw-button gw-button--tertiary">
      {text.organizerConsole.back}
    </Link>
  );
  if (result.status !== "ok") {
    return (
      <div className="gw-stack">
        <h1>{t.title}</h1>
        <p role="alert">{result.status === "forbidden" ? t.forbidden : t.loading}</p>
        {back}
      </div>
    );
  }
  return (
    <div className="gw-stack">
      <h1>{t.title}</h1>
      <p>{t.explain}</p>
      <UsageTable view={result.view} />
      <div className="gw-actions">{back}</div>
    </div>
  );
}
