"use client";

// Log and edit form for activities (FR-2.2-FR-2.9, FR-2.17). Presentation only: the server
// validates and owns every number (SC-002). Notes and other member text render as plain text
// (SC-010); nothing here spreads untrusted objects into elements (SC-011).
import Link from "next/link";
import { useActionState, useState } from "react";
import {
  EFFORT_MAX,
  EFFORT_MIN,
  type ActivityField,
  type ActivityFormValues,
  type ImportFormState,
} from "@/domain/activity";
import { ACTIVITY_TYPES } from "@/domain/activity-types";
import type { OwnActivityView } from "@/domain/views";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";
import { fieldErrorMessage } from "./messages";

// The import review form may also come back with a possible-duplicate warning (FR-3.10).
type Action = (previous: ImportFormState, formData: FormData) => Promise<ImportFormState>;

const idle: ImportFormState = { status: "idle" };
const EFFORT_VALUES = Array.from({ length: EFFORT_MAX - EFFORT_MIN + 1 }, (_, i) => i + EFFORT_MIN);

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function startingValues(
  initial: OwnActivityView | undefined,
  prefilled: ActivityFormValues | undefined,
): ActivityFormValues {
  if (!initial) return prefilled ?? {};
  return {
    date: initial.date,
    type: initial.type,
    durationMinutes: String(initial.durationMinutes),
    distanceKm: initial.distanceKm === null ? "" : initial.distanceKm.toFixed(1),
    elevationGainM: initial.elevationGainM === null ? "" : String(initial.elevationGainM),
    effort: initial.effort === null ? "" : String(initial.effort),
    notes: initial.notes ?? "",
    onlyTotals: initial.onlyTotals ? "on" : "",
  };
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="gw-field-error">
      {message}
    </p>
  );
}

interface FormProps {
  action: Action;
  initial?: OwnActivityView;
  /** Values to start with, for the import review (REQ-009). */
  prefilled?: ActivityFormValues;
  /** Opens "More details" at the start, so extracted distance and ascent are visible. */
  detailsOpen?: boolean;
  submitLabel: string;
  onContinue: () => void;
  continueLabel: string;
}

function ActivityFields({
  action,
  initial,
  prefilled,
  detailsOpen,
  submitLabel,
  onContinue,
  continueLabel,
}: FormProps) {
  const [state, submit, pending] = useActionState(action, idle);

  if (state.status === "saved") {
    return (
      <div className="gw-stack">
        <AstroMoment
          message={text.activity.savedCelebration}
          situation="logging"
          kind="celebration"
        />
        {state.goalReactions.map((reaction) => (
          <AstroMoment
            key={`${reaction.goalId}-${reaction.milestone}`}
            message={`${text.goals.metrics[reaction.metric]}: ${text.goals.reactions[reaction.milestone]}`}
            situation="goal"
            kind="celebration"
          />
        ))}
        {state.newBadges.length > 0 ? (
          <section className="gw-card" aria-labelledby="new-badges-title">
            <h2 id="new-badges-title">{text.activity.newBadges}</h2>
            <ul>
              {state.newBadges.map((badge) => (
                <li key={badge.key}>
                  {badge.group ? `${text.badges.groupEarned}: ` : ""}
                  {badge.name}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="gw-actions">
          <button type="button" className="gw-button gw-button--primary" onClick={onContinue}>
            {continueLabel}
          </button>
          <Link href="/activities" className="gw-button gw-button--secondary">
            {text.activity.actions.viewAll}
          </Link>
        </div>
      </div>
    );
  }

  const errors = state.status === "invalid" ? state.errors : {};
  const values: ActivityFormValues =
    state.status === "invalid" ||
    state.status === "unavailable" ||
    state.status === "possible_duplicate"
      ? state.values
      : startingValues(initial, prefilled);
  const err = (field: ActivityField) => {
    const code = errors[field];
    return code ? fieldErrorMessage(field, code) : undefined;
  };
  const describedBy = (field: ActivityField) => (err(field) ? `${field}-error` : undefined);
  const moreDetailsOpen =
    detailsOpen === true ||
    (state.status === "invalid" &&
      (["distanceKm", "elevationGainM", "effort", "notes"] as const).some((f) => errors[f]));

  return (
    <form action={submit}>
      {state.status === "possible_duplicate" ? (
        <p className="gw-message" role="alert">
          {text.import.duplicate}
        </p>
      ) : null}
      {state.status === "invalid" ? (
        <p className="gw-message" role="alert">
          {text.activity.errors.form}
        </p>
      ) : null}
      {state.status === "unavailable" ? (
        <p className="gw-message" role="alert">
          {text.activity.errors.unavailable}
        </p>
      ) : null}
      {state.status === "not_found" ? (
        <p className="gw-message" role="alert">
          {text.activity.errors.notFound}
        </p>
      ) : null}

      <fieldset className="gw-fieldset" aria-describedby={describedBy("type")}>
        <legend>{text.activity.fields.type}</legend>
        <div className="gw-chips">
          {ACTIVITY_TYPES.map((type) => (
            <label key={type} className="gw-chip">
              <input
                type="radio"
                name="type"
                value={type}
                required
                defaultChecked={values.type === type}
              />
              <span>{text.activity.types[type]}</span>
            </label>
          ))}
        </div>
        <FieldError id="type-error" message={err("type")} />
      </fieldset>

      <label className="gw-field">
        {text.activity.fields.date}
        <input
          name="date"
          type="date"
          required
          defaultValue={values.date ?? localToday()}
          suppressHydrationWarning
          aria-invalid={err("date") ? true : undefined}
          aria-describedby={describedBy("date")}
        />
      </label>
      <FieldError id="date-error" message={err("date")} />

      <label className="gw-field">
        {text.activity.fields.durationMinutes}
        <input
          name="durationMinutes"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          defaultValue={values.durationMinutes ?? ""}
          aria-invalid={err("durationMinutes") ? true : undefined}
          aria-describedby={describedBy("durationMinutes")}
        />
      </label>
      <FieldError id="durationMinutes-error" message={err("durationMinutes")} />

      <details className="gw-details" open={moreDetailsOpen || undefined}>
        <summary>{text.activity.moreDetails}</summary>

        <label className="gw-field">
          {text.activity.fields.distanceKm}
          <input
            name="distanceKm"
            type="number"
            inputMode="decimal"
            min={0}
            step={0.1}
            defaultValue={values.distanceKm ?? ""}
            aria-invalid={err("distanceKm") ? true : undefined}
            aria-describedby={describedBy("distanceKm")}
          />
        </label>
        <FieldError id="distanceKm-error" message={err("distanceKm")} />

        <label className="gw-field">
          {text.activity.fields.elevationGainM}
          <input
            name="elevationGainM"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            defaultValue={values.elevationGainM ?? ""}
            aria-invalid={err("elevationGainM") ? true : undefined}
            aria-describedby={describedBy("elevationGainM")}
          />
        </label>
        <FieldError id="elevationGainM-error" message={err("elevationGainM")} />

        <fieldset className="gw-fieldset" aria-describedby="effort-hint">
          <legend>{text.activity.fields.effort}</legend>
          <p id="effort-hint" className="gw-hint">
            {text.activity.effortLow}. {text.activity.effortHigh}. {text.activity.effortOptional}
          </p>
          <div className="gw-chips">
            {EFFORT_VALUES.map((value) => (
              <label key={value} className="gw-chip gw-chip--number">
                <input
                  type="radio"
                  name="effort"
                  value={value}
                  defaultChecked={values.effort === String(value)}
                />
                <span>{value}</span>
              </label>
            ))}
          </div>
          <FieldError id="effort-error" message={err("effort")} />
        </fieldset>

        <label className="gw-field">
          {text.activity.fields.notes}
          <textarea
            name="notes"
            rows={3}
            defaultValue={values.notes ?? ""}
            aria-invalid={err("notes") ? true : undefined}
            aria-describedby={describedBy("notes")}
          />
        </label>
        <FieldError id="notes-error" message={err("notes")} />

        <label className="gw-check">
          <input type="checkbox" name="onlyTotals" defaultChecked={values.onlyTotals === "on"} />
          <span>{text.activity.fields.onlyTotals}</span>
        </label>
      </details>

      {state.status === "possible_duplicate" ? (
        // The member has seen the warning; this button is their confirmation (FR-3.10).
        <button
          type="submit"
          name="confirmDuplicate"
          value="yes"
          className="gw-button gw-button--primary"
          disabled={pending}
        >
          {text.import.saveAnyway}
        </button>
      ) : (
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {submitLabel}
        </button>
      )}
    </form>
  );
}

/**
 * The activity form. After a successful save it shows the Astro celebration and any new badges
 * (FR-2.17); the button there starts a fresh form.
 */
export function ActivityForm(props: {
  action: Action;
  initial?: OwnActivityView;
  prefilled?: ActivityFormValues;
  detailsOpen?: boolean;
  submitLabel: string;
  continueLabel: string;
}) {
  const [round, setRound] = useState(0);
  return (
    <ActivityFields
      key={round}
      action={props.action}
      initial={props.initial}
      prefilled={props.prefilled}
      detailsOpen={props.detailsOpen}
      submitLabel={props.submitLabel}
      continueLabel={props.continueLabel}
      onContinue={() => setRound((current) => current + 1)}
    />
  );
}
