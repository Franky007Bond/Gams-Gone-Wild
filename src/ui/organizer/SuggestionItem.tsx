"use client";

// One suggested or reported video or quote in the Organizer queue (FR-10.1 to FR-10.3).
// Presentation only: the actions come in as props, the server checks the Organizer role on every
// call and the database policies refuse the same writes (SC-001, SC-016). Nothing here fetches an
// address; "Watch on YouTube" is a plain link the Organizer follows, built only from an address
// that passed the check (SC-009). Text from members renders as text, never as markup (SC-010).
import { useActionState, useState } from "react";
import {
  SUGGESTION_ATTRIBUTION_MAX_LENGTH,
  SUGGESTION_BODY_MAX_LENGTH,
  SUGGESTION_VIDEO_URL_MAX_LENGTH,
  type SuggestionField,
} from "@/domain/motivation";
import type { MotivationAdminFormState, MotivationAdminView } from "@/domain/motivation-admin";
import { text } from "@/ui/text";

export type FormAction = (
  previous: MotivationAdminFormState,
  formData: FormData,
) => Promise<MotivationAdminFormState>;

const idle: MotivationAdminFormState = { status: "idle" };
const t = text.suggestionQueue;

function failure(state: MotivationAdminFormState): string | null {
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

/** A button that runs one action for the item, with an optional confirmation step. */
function ActionButton({
  action,
  label,
  ariaLabel,
  variant,
  confirm,
}: {
  action: FormAction;
  label: string;
  ariaLabel: string;
  variant: "secondary" | "tertiary";
  confirm?: typeof t.remove;
}) {
  const [state, submit, pending] = useActionState(action, idle);
  const [asking, setAsking] = useState(false);
  const message = failure(state);

  return (
    <>
      {confirm && asking ? (
        <form action={submit} role="alertdialog" aria-label={confirm.question} className="gw-card">
          <h4>{confirm.question}</h4>
          <p>{confirm.explain}</p>
          <div className="gw-actions">
            <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
              {confirm.confirm}
            </button>
            <button
              type="button"
              className="gw-button gw-button--secondary"
              onClick={() => setAsking(false)}
            >
              {confirm.keep}
            </button>
          </div>
        </form>
      ) : confirm ? (
        <button
          type="button"
          className={`gw-button gw-button--${variant}`}
          aria-label={ariaLabel}
          onClick={() => setAsking(true)}
        >
          {label}
        </button>
      ) : (
        <form action={submit}>
          <button
            type="submit"
            className={`gw-button gw-button--${variant}`}
            aria-label={ariaLabel}
            disabled={pending}
          >
            {label}
          </button>
        </form>
      )}
      {message ? (
        <p className="gw-message" role="alert">
          {message}
        </p>
      ) : null}
    </>
  );
}

export interface SuggestionActions {
  /** Saves the edit; the approve button submits `intent=approve`. Bound to the item id. */
  save: FormAction;
  reject: FormAction;
  remove: FormAction;
  check: FormAction;
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="gw-field-error">
      {message}
    </p>
  );
}

export function SuggestionItem({
  item,
  actions,
}: {
  item: MotivationAdminView;
  actions: SuggestionActions;
}) {
  const [state, submit, pending] = useActionState(actions.save, idle);
  const pendingReview = item.status === "pending";
  const errors: Partial<Record<SuggestionField, string>> =
    state.status === "invalid" ? state.errors : {};
  const message = failure(state);
  const id = (name: string) => `suggestion-${item.id}-${name}`;
  const label = (verb: string) => `${verb}: ${item.body}`;

  return (
    <li className="gw-card gw-stack">
      <p>
        <strong>{t.kind[item.kind]}</strong>
      </p>
      {item.kind === "video" ? (
        item.href ? (
          <p>
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${t.openVideoLabel} ${item.body}`}
            >
              {t.openVideo}
            </a>
          </p>
        ) : (
          <p className="gw-message" role="note">
            {t.noLink}
          </p>
        )
      ) : null}
      <form action={submit} className="gw-stack" aria-label={label(t.save)}>
        <input type="hidden" name="kind" value={item.kind} />
        <div className="gw-field">
          <label htmlFor={id("body")}>{t.fields.body}</label>
          <textarea
            id={id("body")}
            name="body"
            rows={3}
            required
            maxLength={SUGGESTION_BODY_MAX_LENGTH}
            defaultValue={item.body}
            aria-invalid={errors.body ? true : undefined}
            aria-describedby={errors.body ? id("body-error") : undefined}
          />
          {errors.body ? <FieldError id={id("body-error")} message={t.errors.body} /> : null}
        </div>
        <div className="gw-field">
          <label htmlFor={id("attribution")}>{t.fields.attribution}</label>
          <input
            id={id("attribution")}
            name="attribution"
            type="text"
            required={item.kind === "quote"}
            maxLength={SUGGESTION_ATTRIBUTION_MAX_LENGTH}
            defaultValue={item.attribution ?? ""}
            aria-invalid={errors.attribution ? true : undefined}
            aria-describedby={errors.attribution ? id("attribution-error") : undefined}
          />
          {errors.attribution ? (
            <FieldError id={id("attribution-error")} message={t.errors.attribution} />
          ) : null}
        </div>
        {item.kind === "video" ? (
          <div className="gw-field">
            <label htmlFor={id("videoUrl")}>{t.fields.videoUrl}</label>
            <input
              id={id("videoUrl")}
              name="videoUrl"
              type="url"
              inputMode="url"
              autoComplete="off"
              required
              maxLength={SUGGESTION_VIDEO_URL_MAX_LENGTH}
              defaultValue={item.videoUrl}
              aria-invalid={errors.videoUrl ? true : undefined}
              aria-describedby={errors.videoUrl ? id("videoUrl-error") : undefined}
            />
            {errors.videoUrl ? (
              <FieldError id={id("videoUrl-error")} message={t.errors.videoUrl} />
            ) : null}
          </div>
        ) : null}
        <div className="gw-actions">
          <button
            type="submit"
            name="intent"
            value={pendingReview ? "approve" : "save"}
            className="gw-button gw-button--primary"
            disabled={pending}
          >
            {pendingReview ? t.approve : t.save}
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
        {item.flagged ? (
          <ActionButton
            action={actions.check}
            label={t.checked}
            ariaLabel={label(t.checked)}
            variant="secondary"
          />
        ) : null}
        {pendingReview ? (
          <ActionButton
            action={actions.reject}
            label={t.reject}
            ariaLabel={label(t.reject)}
            variant="tertiary"
          />
        ) : (
          <ActionButton
            action={actions.remove}
            label={t.remove.action}
            ariaLabel={label(t.remove.action)}
            variant="tertiary"
            confirm={t.remove}
          />
        )}
      </div>
    </li>
  );
}
