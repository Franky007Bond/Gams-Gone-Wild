import Link from "next/link";
import type { MotivationAdminView } from "@/domain/motivation-admin";
import { readSuggestionQueueView } from "@/server/organizer/commands";
import { SuggestionItem } from "@/ui/organizer/SuggestionItem";
import { text } from "@/ui/text";
import {
  checkVideoAction,
  rejectSuggestionAction,
  removeVideoAction,
  saveSuggestionAction,
} from "./actions";

export const metadata = { title: text.suggestionQueue.title };

function Section({
  id,
  title,
  empty,
  items,
}: {
  id: string;
  title: string;
  empty: string;
  items: readonly MotivationAdminView[];
}) {
  return (
    <section aria-labelledby={id} className="gw-stack">
      <h2 id={id}>{title}</h2>
      {items.length === 0 ? (
        <p className="gw-hint">{empty}</p>
      ) : (
        <ul className="gw-list">
          {items.map((item) => (
            <SuggestionItem
              key={item.id}
              item={item}
              actions={{
                save: saveSuggestionAction.bind(null, item.id),
                reject: rejectSuggestionAction.bind(null, item.id),
                remove: removeVideoAction.bind(null, item.id),
                check: checkVideoAction.bind(null, item.id),
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// Organizer-only (FR-10.1 to FR-10.3). The role is read on the server; a Member sees no content
// and no controls, and every write command refuses them again (SC-001, SC-016).
export default async function SuggestionQueuePage() {
  const result = await readSuggestionQueueView();
  const t = text.suggestionQueue;
  const back = (
    <Link href="/organizer" className="gw-button gw-button--tertiary">
      {text.organizerConsole.back}
    </Link>
  );
  if (result.status !== "ok") {
    return (
      <div className="gw-stack">
        <h1>{t.title}</h1>
        <p role="alert">
          {result.status === "forbidden"
            ? text.organizerConsole.forbidden
            : text.organizerConsole.loading}
        </p>
        {back}
      </div>
    );
  }
  const { pending, flagged } = result.view;
  return (
    <div className="gw-stack">
      <h1>{t.title}</h1>
      <p>{t.explain}</p>
      <Section id="pending-heading" title={t.pendingTitle} empty={t.pendingEmpty} items={pending} />
      <Section id="flagged-heading" title={t.flaggedTitle} empty={t.flaggedEmpty} items={flagged} />
      <div className="gw-actions">{back}</div>
    </div>
  );
}
