// Weekly goal progress (REQ-011; FR-4.16, FR-4.19). Presentation only: progress, percent, and
// milestone were decided by the domain. A goal that fell short is shown as plain numbers, never
// with a negative message (FR-4.19). Everything renders as text (SC-010).
import Link from "next/link";
import type { GoalMetric, GoalProgress, GoalsView } from "@/domain/goals";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";

export function formatGoalValue(metric: GoalMetric, value: number): string {
  return metric === "sessions" ? `${value}` : `${value} ${text.goals.units[metric]}`;
}

function GoalCard({ goal }: { goal: GoalProgress }) {
  const name = text.goals.metrics[goal.metric];
  const summary = `${formatGoalValue(goal.metric, goal.current)} ${text.goals.of} ${formatGoalValue(goal.metric, goal.target)}`;
  return (
    <li className="gw-card gw-goal">
      <div className="gw-goal-head">
        <h3>{name}</h3>
        {goal.paused ? <span className="gw-tag">{text.goals.paused}</span> : null}
      </div>
      <progress
        max={100}
        value={Math.min(goal.percent, 100)}
        aria-label={`${text.goals.progressLabel} ${name}`}
      />
      <p>
        {summary} · {goal.percent}% {text.goals.percentLabel}
      </p>
      {goal.paused ? <p className="gw-hint">{text.goals.pausedNote}</p> : null}
    </li>
  );
}

/** FR-4.16: the home-screen goal cards, or a friendly invitation when there is no goal yet. */
export function GoalCards({ view }: { view: GoalsView }) {
  return (
    <section className="gw-stack" aria-labelledby="goals-home-title">
      <h2 id="goals-home-title">{text.goals.homeTitle}</h2>
      {view.goals.length === 0 ? (
        <AstroMoment message={text.goals.emptyHome} situation="empty" keepMessage />
      ) : (
        <ul className="gw-goals">
          {view.goals.map((goal) => (
            <GoalCard key={goal.id} goal={goal} />
          ))}
        </ul>
      )}
      <div className="gw-actions">
        <Link href="/goals" className="gw-button gw-button--secondary">
          {view.goals.length === 0 ? text.goals.setGoal : text.goals.manage}
        </Link>
      </div>
    </section>
  );
}
