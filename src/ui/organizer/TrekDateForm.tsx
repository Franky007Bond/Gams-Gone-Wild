"use client";

// The trek start date form (FR-9.5, FR-9.7). Presentation only: the server checks the Organizer
// role and validates the date (SC-001, SC-002). An empty field removes the date. There is no field
// for a route, distance, or ascent (FR-9.8).
import { useActionState } from "react";
import type { TrekDateFormState } from "@/domain/trek";
import { text } from "@/ui/text";

type Action = (previous: TrekDateFormState, formData: FormData) => Promise<TrekDateFormState>;

const idle: TrekDateFormState = { status: "idle" };
const t = text.trekDate;

export function TrekDateForm({ action, current }: { action: Action; current: string | null }) {
  const [state, submit, pending] = useActionState(action, idle);
  const invalid = state.status === "invalid";
  const failure =
    state.status === "forbidden"
      ? t.errors.forbidden
      : state.status === "unavailable"
        ? t.errors.unavailable
        : null;

  return (
    <form action={submit} className="gw-card gw-stack" aria-labelledby="trek-date-heading">
      <h2 id="trek-date-heading">{t.title}</h2>
      <p>{current ? `${t.current} ${current}` : t.none}</p>
      {state.status === "saved" ? (
        <p className="gw-message" role="status">
          {state.cleared ? t.cleared : t.saved}
        </p>
      ) : null}
      {failure ? (
        <p className="gw-message" role="alert">
          {failure}
        </p>
      ) : null}
      <div className="gw-field">
        <label htmlFor="trek-date">{t.label}</label>
        <input
          id="trek-date"
          name="date"
          type="date"
          defaultValue={current ?? ""}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? "trek-date-error" : undefined}
        />
        {invalid ? (
          <p id="trek-date-error" className="gw-field-error">
            {t.errors.date}
          </p>
        ) : null}
      </div>
      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {t.save}
        </button>
      </div>
    </form>
  );
}
