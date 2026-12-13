import type { GoalsView } from "@/domain/goals";
import { readGoalsIfSignedIn } from "@/server/goals/commands";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { GoalCards } from "@/ui/goals/GoalCards";
import { text } from "@/ui/text";

// Home screen shell. The rest of the home screen belongs to later requirements; the goal cards
// are REQ-011 (FR-4.16). Without a session the shell shows no goal section at all.
export default async function HomePage() {
  // A goals failure must not take the whole home screen down: show a gentle note instead.
  let goals: GoalsView | null = null;
  let failed = false;
  try {
    goals = await readGoalsIfSignedIn();
  } catch {
    failed = true;
  }

  return (
    <>
      <h1>{text.appName}</h1>
      <AstroMoment message={text.homePlaceholder} />
      {goals ? <GoalCards view={goals} /> : null}
      {failed ? (
        <p className="gw-message" role="status">
          {text.goals.errors.loading}
        </p>
      ) : null}
    </>
  );
}
