"use client";

// Set-or-change form for weekly goals (FR-4.15, FR-4.18). Presentation only: the server validates
// the metric and target (SC-002). Nothing member-typed is rendered as markup (SC-010).
import { useActionState } from "react";
import { GOAL_LIMITS, GOAL_METRICS, type GoalFieldError, type GoalFormState } from "@/domain/goals";
import { text } from "@/ui/text";

type Action = (previous: GoalFormState, formData: FormData) => Promise<GoalFormState>;

const idle: GoalFormState = { status: "idle" };

function errorMessage(error: GoalFieldError): string {
  const t = text.goals.errors;
  if (error === "required") return t.required;
  if (error === "out_of_range") return t.outOfRange;
  return t.invalid;
}

export function GoalForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "invalid" || state.status === "unavailable" ? state.values : {};
  const metricError = errors.metric ? errorMessage(errors.metric) : undefined;
  const targetError = errors.target ? errorMessage(errors.target) : undefined;

  return (
    <form action={submit} className="gw-card gw-stack">
      <h2>{text.goals.form.title}</h2>
      <p className="gw-hint">{text.goals.form.hint}</p>
      {state.status === "saved" ? (
        <p className="gw-message" role="status">
          {text.goals.form.saved}
        </p>
      ) : null}
      {state.status === "invalid" ? (
        <p className="gw-message" role="alert">
          {text.goals.errors.form}
        </p>
      ) : null}
      {state.status === "unavailable" ? (
        <p className="gw-message" role="alert">
          {text.goals.errors.unavailable}
        </p>
      ) : null}

      <fieldset className="gw-fieldset" aria-describedby={metricError ? "metric-error" : undefined}>
        <legend>{text.goals.form.metric}</legend>
        <div className="gw-chips">
          {GOAL_METRICS.map((metric) => (
            <label key={metric} className="gw-chip">
              <input
                type="radio"
                name="metric"
                value={metric}
                required
                defaultChecked={values.metric === metric}
              />
              <span>{text.goals.metrics[metric]}</span>
            </label>
          ))}
        </div>
        {metricError ? (
          <p id="metric-error" className="gw-field-error">
            {metricError}
          </p>
        ) : null}
      </fieldset>

      <label className="gw-field">
        {text.goals.form.target}
        <input
          name="target"
          type="number"
          inputMode="decimal"
          min={0.1}
          max={Math.max(...GOAL_METRICS.map((m) => GOAL_LIMITS[m].max))}
          step={0.1}
          required
          defaultValue={values.target ?? ""}
          aria-invalid={targetError ? true : undefined}
          aria-describedby={targetError ? "target-error" : undefined}
        />
      </label>
      {targetError ? (
        <p id="target-error" className="gw-field-error">
          {targetError}
        </p>
      ) : null}

      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {text.goals.form.save}
        </button>
      </div>
    </form>
  );
}
