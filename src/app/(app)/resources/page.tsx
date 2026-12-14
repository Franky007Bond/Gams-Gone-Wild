import Link from "next/link";
import { readOwnResourceLibrary } from "@/server/resources/commands";
import { ResourceLibrary } from "@/ui/resources/ResourceLibrary";
import { SuggestResourceForm } from "@/ui/resources/SuggestResourceForm";
import { text } from "@/ui/text";
import {
  openedResourceAction,
  reportResourceAction,
  searchResourcesAction,
  suggestResourceAction,
} from "./actions";

export const metadata = { title: text.resources.title };

// FR-8.1-FR-8.6. The page lists the approved library; searching, reporting, and suggesting go
// through server actions that check the member and validate every value (SC-001, SC-002).
export default async function ResourcesPage() {
  const result = await readOwnResourceLibrary({});
  return (
    <div className="gw-stack">
      <h1>{text.resources.title}</h1>
      <p>{text.resources.intro}</p>
      {result.status === "ok" ? (
        <>
          {result.canManage ? (
            <div className="gw-actions">
              <Link href="/organizer/resources" className="gw-button gw-button--secondary">
                {text.resources.manage}
              </Link>
            </div>
          ) : null}
          <ResourceLibrary
            initial={result.resources}
            actions={{
              search: searchResourcesAction,
              report: reportResourceAction,
              opened: openedResourceAction,
            }}
          />
        </>
      ) : (
        <p className="gw-message" role="alert">
          {text.resources.search.error}
        </p>
      )}
      <SuggestResourceForm action={suggestResourceAction} />
    </div>
  );
}
