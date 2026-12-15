"use client";

// One Astro line in the Organizer screen (FR-12.6), and the form that adds one. Presentation only:
// the actions come in as props, the server checks the Organizer role on every call and the database
// policies refuse the same writes (SC-001, SC-016). A line is plain text: it is shown in a text
// field and rendered as text everywhere else, never as markup (SC-010).
import { useActionState, useState } from "react";
import { ASTRO_POSES } from "@/domain/astro";
import {
  ASTRO_LINE_MAX_LENGTH,
  ASTRO_SITUATIONS,
  type AstroLineAdminView,
  type AstroLineErrors,
  type AstroLineFormState,
} from "@/domain/astro-lines";
import { text } from "@/ui/text";

export type AstroLineAction = (
  previous: AstroLineFormState,
  formData: FormData,
) => Promise<AstroLineFormState>;

export interface AstroLineActions {
  /** Saves the edit. Bound to the line id by the page. */
  save: AstroLineAction;
  /** Removes the line. Bound to the line id by the page. */
  remove: AstroLineAction;
}

const idle: AstroLineFormState = { status: "idle" };
const t = text.astroAdmin;

function failure(state: AstroLineFormState): string | null {
  switch (state.status) {
    case "forbidden":
      return t.errors.forbidden;
    case "not_found":
      return t.errors.notFound;
    case "unavailable":
      return t.errors.unavailable;
    case "invalid":
      return t.errors.form;
    default:
      return null;
  }
}

function LineFields({
  idPrefix,
  errors,
  defaults,
}: {
  idPrefix: string;
  errors: AstroLineErrors;
  defaults?: { situation: string; body: string; pose: string; active: boolean };
}) {
  const id = (name: string) => `${idPrefix}-${name}`;
  const invalid = (name: keyof AstroLineErrors) => (errors[name] ? true : undefined);
  const describedBy = (name: keyof AstroLineErrors) =>
    errors[name] ? id(`${name}-error`) : undefined;

  return (
    <>
      <div className="gw-field">
        <label htmlFor={id("situation")}>{t.fields.situation}</label>
        <select
          id={id("situation")}
          name="situation"
          required
          defaultValue={defaults?.situation ?? ""}
          aria-invalid={invalid("situation")}
          aria-describedby={describedBy("situation")}
        >
          {defaults ? null : <option value="" />}
          {ASTRO_SITUATIONS.map((key) => (
            <option key={key} value={key}>
              {t.situations[key]}
            </option>
          ))}
        </select>
        {errors.situation ? (
          <p id={id("situation-error")} className="gw-message" role="alert">
            {t.errors.situation}
          </p>
        ) : null}
      </div>
      <div className="gw-field">
        <label htmlFor={id("body")}>{t.fields.body}</label>
        <textarea
          id={id("body")}
          name="body"
          rows={2}
          required
          maxLength={ASTRO_LINE_MAX_LENGTH}
          defaultValue={defaults?.body ?? ""}
          aria-invalid={invalid("body")}
          aria-describedby={describedBy("body")}
        />
        {errors.body ? (
          <p id={id("body-error")} className="gw-message" role="alert">
            {t.errors.body}
          </p>
        ) : null}
      </div>
      <div className="gw-field">
        <label htmlFor={id("pose")}>{t.fields.pose}</label>
        <select
          id={id("pose")}
          name="pose"
          defaultValue={defaults?.pose ?? ""}
          aria-invalid={invalid("pose")}
          aria-describedby={describedBy("pose")}
        >
          <option value="">{t.noPose}</option>
          {ASTRO_POSES.map((key) => (
            <option key={key} value={key}>
              {t.poses[key]}
            </option>
          ))}
        </select>
        {errors.pose ? (
          <p id={id("pose-error")} className="gw-message" role="alert">
            {t.errors.pose}
          </p>
        ) : null}
      </div>
      <div className="gw-field">
        <label htmlFor={id("active")}>
          <input
            id={id("active")}
            name="active"
            type="checkbox"
            defaultChecked={defaults ? defaults.active : true}
          />{" "}
          {t.fields.active}
        </label>
      </div>
    </>
  );
}

function RemoveButton({ action, line }: { action: AstroLineAction; line: string }) {
  const [state, submit, pending] = useActionState(action, idle);
  const [asking, setAsking] = useState(false);
  const message = failure(state);
  return (
    <>
      {asking ? (
        <form action={submit} role="alertdialog" aria-label={t.remove.question} className="gw-card">
          <h4>{t.remove.question}</h4>
          <p>{t.remove.explain}</p>
          <div className="gw-actions">
            <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
              {t.remove.confirm}
            </button>
            <button
              type="button"
              className="gw-button gw-button--secondary"
              onClick={() => setAsking(false)}
            >
              {t.remove.keep}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="gw-button gw-button--tertiary"
          aria-label={`${t.remove.action}: ${line}`}
          onClick={() => setAsking(true)}
        >
          {t.remove.action}
        </button>
      )}
      {message ? (
        <p className="gw-message" role="alert">
          {message}
        </p>
      ) : null}
    </>
  );
}

export function AstroLineAdminItem({
  line,
  actions,
}: {
  line: AstroLineAdminView;
  actions: AstroLineActions;
}) {
  const [state, submit, pending] = useActionState(actions.save, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const message = failure(state);

  return (
    <li className="gw-card gw-stack">
      {line.active ? null : <p className="gw-hint">{t.switchedOff}</p>}
      <form action={submit} className="gw-stack" aria-label={`${t.save}: ${line.body}`}>
        <LineFields
          idPrefix={`astro-line-${line.id}`}
          errors={errors}
          defaults={{
            situation: line.situation,
            body: line.body,
            pose: line.pose ?? "",
            active: line.active,
          }}
        />
        <div className="gw-actions">
          <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
            {t.save}
          </button>
        </div>
        {state.status === "saved" ? (
          <p className="gw-message" role="status">
            {t.saved}
          </p>
        ) : null}
        {message ? (
          <p className="gw-message" role="alert">
            {message}
          </p>
        ) : null}
      </form>
      <div className="gw-actions">
        <RemoveButton action={actions.remove} line={line.body} />
      </div>
    </li>
  );
}

/** FR-12.6: adds a line. It is live as soon as it is saved, unless the box is cleared. */
export function AddAstroLineForm({ action }: { action: AstroLineAction }) {
  const [state, submit, pending] = useActionState(action, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const message = failure(state);

  return (
    <form action={submit} className="gw-card gw-stack" aria-labelledby="add-astro-heading">
      <h2 id="add-astro-heading">{t.addTitle}</h2>
      {state.status === "saved" ? (
        <p className="gw-message" role="status">
          {t.added}
        </p>
      ) : null}
      {message ? (
        <p className="gw-message" role="alert">
          {message}
        </p>
      ) : null}
      <LineFields idPrefix="add-astro" errors={errors} />
      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {t.add}
        </button>
      </div>
    </form>
  );
}
