"use client";

// Start-or-replace form for the group challenge (FR-4.20, FR-4.23). Presentation only: the server
// checks the Organizer role and validates every field (SC-001, SC-002). Nothing member-typed is
// rendered as markup (SC-010).
import { useActionState, type ReactNode } from "react";
import {
  CHALLENGE_LIMITS,
  CHALLENGE_METRICS,
  type ChallengeFieldError,
  type ChallengeFormState,
} from "@/domain/challenges";
import { text } from "@/ui/text";

type Action = (previous: ChallengeFormState, formData: FormData) => Promise<ChallengeFormState>;

const idle: ChallengeFormState = { status: "idle" };

function errorMessage(error: ChallengeFieldError): string {
  const t = text.challenge.errors;
  if (error === "required") return t.required;
  if (error === "out_of_range") return t.outOfRange;
  return t.invalid;
}

export function ChallengeForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "idle" || state.status === "saved" ? {} : state.values;
  const f = text.challenge.admin.form;

  function field(name: "target" | "periodStart" | "periodEnd", label: string, input: ReactNode) {
    const error = errors[name] ? errorMessage(errors[name]) : undefined;
    return (
      <>
        <label className="gw-field">
          {label}
          {input}
        </label>
        {error ? (
          <p id={`${name}-error`} className="gw-field-error">
            {error}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <form action={submit} className="gw-card gw-stack">
      <h2>{f.title}</h2>
      <p className="gw-hint">{f.hint}</p>
      {state.status === "saved" ? (
        <p className="gw-message" role="status">
          {f.saved}
        </p>
      ) : null}
      {state.status === "invalid" ? (
        <p className="gw-message" role="alert">
          {text.challenge.errors.form}
        </p>
      ) : null}
      {state.status === "forbidden" ? (
        <p className="gw-message" role="alert">
          {text.challenge.admin.forbidden}
        </p>
      ) : null}
      {state.status === "unavailable" ? (
        <p className="gw-message" role="alert">
          {text.challenge.errors.unavailable}
        </p>
      ) : null}

      <fieldset
        className="gw-fieldset"
        aria-describedby={errors.metric ? "metric-error" : undefined}
      >
        <legend>{f.metric}</legend>
        <div className="gw-chips">
          {CHALLENGE_METRICS.map((metric) => (
            <label key={metric} className="gw-chip">
              <input
                type="radio"
                name="metric"
                value={metric}
                required
                defaultChecked={values.metric === metric}
              />
              <span>{text.challenge.metrics[metric]}</span>
            </label>
          ))}
        </div>
        {errors.metric ? (
          <p id="metric-error" className="gw-field-error">
            {errorMessage(errors.metric)}
          </p>
        ) : null}
      </fieldset>

      {field(
        "target",
        f.target,
        <input
          name="target"
          type="number"
          inputMode="decimal"
          min={0.1}
          max={Math.max(...CHALLENGE_METRICS.map((m) => CHALLENGE_LIMITS[m].max))}
          step={0.1}
          required
          defaultValue={values.target ?? ""}
          aria-invalid={errors.target ? true : undefined}
          aria-describedby={errors.target ? "target-error" : undefined}
        />,
      )}
      {field(
        "periodStart",
        f.periodStart,
        <input
          name="periodStart"
          type="date"
          required
          defaultValue={values.periodStart ?? ""}
          aria-invalid={errors.periodStart ? true : undefined}
          aria-describedby={errors.periodStart ? "periodStart-error" : undefined}
        />,
      )}
      {field(
        "periodEnd",
        f.periodEnd,
        <input
          name="periodEnd"
          type="date"
          required
          defaultValue={values.periodEnd ?? ""}
          aria-invalid={errors.periodEnd ? true : undefined}
          aria-describedby={errors.periodEnd ? "periodEnd-error" : undefined}
        />,
      )}

      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {f.save}
        </button>
      </div>
    </form>
  );
}
