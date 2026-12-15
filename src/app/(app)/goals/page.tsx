import Link from "next/link";
import { readOwnGoals } from "@/server/goals/commands";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { GoalForm } from "@/ui/goals/GoalForm";
import { GoalManageList } from "@/ui/goals/GoalManageList";
import { text } from "@/ui/text";
import { pauseGoalAction, removeGoalAction, saveGoalAction } from "./actions";

export const metadata = { title: text.goals.title };

export default async function GoalsPage() {
  const view = await readOwnGoals();
  return (
    <div className="gw-stack">
      <h1>{text.goals.title}</h1>
      <p>{text.goals.explain}</p>
      {view.goals.length === 0 ? (
        <AstroMoment message={text.goals.emptyManage} situation="empty" keepMessage />
      ) : (
        <>
          <GoalManageList
            goals={view.goals}
            pauseAction={pauseGoalAction}
            removeAction={removeGoalAction}
          />
          <p className="gw-hint">{text.goals.removeNote}</p>
        </>
      )}
      <GoalForm action={saveGoalAction} />
      <div className="gw-actions">
        <Link href="/" className="gw-button gw-button--tertiary">
          {text.goals.backHome}
        </Link>
      </div>
    </div>
  );
}
