import { requireMember } from "@/server/access/commands";
import { ActivityForm } from "@/ui/activities/ActivityForm";
import { text } from "@/ui/text";
import { logActivityAction } from "./actions";

export const metadata = { title: text.activity.logTitle };

export default async function LogPage() {
  await requireMember();
  return (
    <>
      <h1>{text.activity.logTitle}</h1>
      <ActivityForm
        action={logActivityAction}
        submitLabel={text.activity.actions.save}
        continueLabel={text.activity.actions.logAnother}
      />
    </>
  );
}
