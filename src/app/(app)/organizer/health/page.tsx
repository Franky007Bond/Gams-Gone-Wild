import Link from "next/link";
import { readGroupHealthView } from "@/server/organizer/commands";
import { GroupHealthCards } from "@/ui/organizer/GroupHealthCards";
import { text } from "@/ui/text";

export const metadata = { title: text.groupHealth.title };

// Organizer-only (FR-10.6, FR-10.7). The role is read on the server and the inactive count is
// bucketed there (SC-019); a Member gets no figures at all.
export default async function GroupHealthPage() {
  const result = await readGroupHealthView();
  const t = text.groupHealth;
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
      <GroupHealthCards view={result.view} />
      <div className="gw-actions">{back}</div>
    </div>
  );
}
