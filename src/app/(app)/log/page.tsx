import { requireMember } from "@/server/access/commands";
import { ImportFlow } from "@/ui/import/ImportFlow";
import { text } from "@/ui/text";
import { logActivityAction, saveImportedActivityAction } from "./actions";

export const metadata = { title: text.activity.logTitle };

export default async function LogPage() {
  await requireMember();
  return (
    <>
      <h1>{text.activity.logTitle}</h1>
      <ImportFlow manualAction={logActivityAction} importAction={saveImportedActivityAction} />
    </>
  );
}
