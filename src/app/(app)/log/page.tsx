import { requireMember } from "@/server/access/commands";
import { recordEvent } from "@/server/analytics/events";
import { ImportFlow } from "@/ui/import/ImportFlow";
import { text } from "@/ui/text";
import { logActivityAction, reportImportErrorAction, saveImportedActivityAction } from "./actions";

export const metadata = { title: text.activity.logTitle };

export default async function LogPage() {
  await requireMember();
  // FR-13.1: opening the form is "activity logging started". Name only; never blocks the page.
  await recordEvent("activity_log_started");
  return (
    <>
      <h1>{text.activity.logTitle}</h1>
      <ImportFlow
        manualAction={logActivityAction}
        importAction={saveImportedActivityAction}
        onImportError={reportImportErrorAction}
      />
    </>
  );
}
