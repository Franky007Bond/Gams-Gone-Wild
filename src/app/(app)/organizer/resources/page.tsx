import Link from "next/link";
import type { ResourceAdminView } from "@/domain/resources";
import { readResourceAdminView } from "@/server/resources/commands";
import { AddResourceForm, ResourceAdminItem } from "@/ui/resources/ResourceAdminItem";
import { text } from "@/ui/text";
import {
  addResourceAction,
  checkResourceAction,
  rejectResourceAction,
  removeResourceAction,
  saveResourceAction,
} from "./actions";

export const metadata = { title: text.resourceAdmin.title };

function Section({
  id,
  title,
  empty,
  items,
}: {
  id: string;
  title: string;
  empty: string;
  items: readonly ResourceAdminView[];
}) {
  return (
    <section aria-labelledby={id} className="gw-stack">
      <h2 id={id}>{title}</h2>
      {items.length === 0 ? (
        <p className="gw-hint">{empty}</p>
      ) : (
        <ul className="gw-list">
          {items.map((resource) => (
            <ResourceAdminItem
              key={resource.id}
              resource={resource}
              actions={{
                save: saveResourceAction.bind(null, resource.id),
                reject: rejectResourceAction.bind(null, resource.id),
                remove: removeResourceAction.bind(null, resource.id),
                check: checkResourceAction.bind(null, resource.id),
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// Organizer-only (FR-8.7, FR-10.1-FR-10.3). The role is read on the server; a Member sees no
// content and no controls, and every write command refuses them again (SC-001, SC-016).
export default async function ResourceAdminPage() {
  const result = await readResourceAdminView();
  const t = text.resourceAdmin;
  const back = (
    <Link href="/resources" className="gw-button gw-button--tertiary">
      {t.back}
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
  const { pending, flagged, approved } = result.overview;
  return (
    <div className="gw-stack">
      <h1>{t.title}</h1>
      <Section id="pending-heading" title={t.pendingTitle} empty={t.pendingEmpty} items={pending} />
      <Section id="flagged-heading" title={t.flaggedTitle} empty={t.flaggedEmpty} items={flagged} />
      <Section
        id="library-heading"
        title={t.libraryTitle}
        empty={t.libraryEmpty}
        items={approved}
      />
      <AddResourceForm action={addResourceAction} />
      <div className="gw-actions">{back}</div>
    </div>
  );
}
