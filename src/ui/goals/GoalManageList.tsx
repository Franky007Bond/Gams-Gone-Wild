// The member's goals with pause, resume, and remove (FR-4.18). The actions come in as props from
// the page, so this component never imports server code. Nothing here judges a week that fell
// short (FR-4.19).
import type { GoalProgress } from "@/domain/goals";
import { text } from "@/ui/text";
import { formatGoalValue } from "./GoalCards";

type PauseAction = (id: string, formData: FormData) => void | Promise<void>;
type RemoveAction = (id: string) => void | Promise<void>;

export function GoalManageList({
  goals,
  pauseAction,
  removeAction,
}: {
  goals: readonly GoalProgress[];
  pauseAction: PauseAction;
  removeAction: RemoveAction;
}) {
  return (
    <ul className="gw-goals">
      {goals.map((goal) => {
        const name = text.goals.metrics[goal.metric];
        return (
          <li key={goal.id} className="gw-card gw-goal">
            <div className="gw-goal-head">
              <h3>{name}</h3>
              {goal.paused ? <span className="gw-tag">{text.goals.paused}</span> : null}
            </div>
            <p>
              {formatGoalValue(goal.metric, goal.current)} {text.goals.of}{" "}
              {formatGoalValue(goal.metric, goal.target)}
            </p>
            <div className="gw-actions">
              <form action={pauseAction.bind(null, goal.id)}>
                <input type="hidden" name="paused" value={goal.paused ? "no" : "yes"} />
                <button
                  type="submit"
                  className="gw-button gw-button--secondary"
                  aria-label={`${goal.paused ? text.goals.actions.resume : text.goals.actions.pause} ${name}`}
                >
                  {goal.paused ? text.goals.actions.resume : text.goals.actions.pause}
                </button>
              </form>
              <form action={removeAction.bind(null, goal.id)}>
                <button
                  type="submit"
                  className="gw-button gw-button--tertiary"
                  aria-label={`${text.goals.actions.remove} ${name}`}
                >
                  {text.goals.actions.remove}
                </button>
              </form>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
