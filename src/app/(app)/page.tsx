import type { GoalsView } from "@/domain/goals";
import { readOwnGoals } from "@/server/goals/commands";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { GoalCards } from "@/ui/goals/GoalCards";
import { text } from "@/ui/text";

// Home screen shell. The rest of the home screen belongs to later requirements; the goal cards
// are REQ-011 (FR-4.16).
export default async function HomePage() {
  // A goals failure must not take the whole home screen down: show a gentle note instead. The
  // sign-in redirect (a thrown redirect, not an error to swallow) still has to reach the router.
  let goals: GoalsView | null = null;
  try {
    goals = await readOwnGoals();
  } catch (error) {
    if (isRedirect(error)) throw error;
  }

  return (
    <>
      <h1>{text.appName}</h1>
      <AstroMoment message={text.homePlaceholder} />
      {goals ? (
        <GoalCards view={goals} />
      ) : (
        <p className="gw-message" role="status">
          {text.goals.errors.loading}
        </p>
      )}
    </>
  );
}

/** Next.js redirects are thrown; they carry a digest that starts with NEXT_REDIRECT. */
function isRedirect(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}
