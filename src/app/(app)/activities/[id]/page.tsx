import { notFound } from "next/navigation";
import { readOwnActivity } from "@/server/activities/commands";
import { ActivityForm } from "@/ui/activities/ActivityForm";
import { DeleteActivity } from "@/ui/activities/DeleteActivity";
import { text } from "@/ui/text";
import { deleteActivityAction, editActivityAction } from "./actions";

export const metadata = { title: text.activity.editTitle };

export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Missing and someone else's look the same: both are "not found" (FR-2.13).
  const activity = await readOwnActivity(id);
  if (!activity) notFound();
  return (
    <div className="gw-stack">
      <h1>{text.activity.editTitle}</h1>
      <ActivityForm
        action={editActivityAction.bind(null, activity.id)}
        initial={activity}
        submitLabel={text.activity.actions.saveChanges}
        continueLabel={text.activity.actions.keepEditing}
      />
      <DeleteActivity action={deleteActivityAction.bind(null, activity.id)} />
    </div>
  );
}
