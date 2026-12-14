"use client";

// One resource in the Organizer screen (FR-8.7, FR-10.1-FR-10.3), and the form that adds one.
// Presentation only: the actions come in as props, the server checks the Organizer role on every
// call and the database policies refuse the same writes (SC-001, SC-016). Nothing here fetches an
// address; "Open link" is a plain link the Organizer follows, built only from an address that
// passed the check (SC-009). Text from members renders as text, never as markup (SC-010).
import { useActionState, useState } from "react";
import type { ResourceAdminView, ResourceFormState } from "@/domain/resources";
import { text } from "@/ui/text";
import { ResourceFields } from "./ResourceFields";

export type FormAction = (
  previous: ResourceFormState,
  formData: FormData,
) => Promise<ResourceFormState>;

const idle: ResourceFormState = { status: "idle" };
const t = text.resourceAdmin;

function failure(state: ResourceFormState): string | null {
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

/** A button that runs one action for the resource, with an optional confirmation step. */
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

export interface ResourceAdminActions {
  /** Saves the edit; the approve button submits `intent=approve`. Bound to the resource id. */
  save: FormAction;
  reject: FormAction;
  remove: FormAction;
  check: FormAction;
}

export function ResourceAdminItem({
  resource,
  actions,
}: {
  resource: ResourceAdminView;
  actions: ResourceAdminActions;
}) {
  const [state, submit, pending] = useActionState(actions.save, idle);
  const pendingReview = resource.status === "pending";
  const errors = state.status === "invalid" ? state.errors : {};
  const message = failure(state);
  const label = (verb: string) => `${verb} ${resource.title}`;

  return (
    <li className="gw-card gw-stack">
      {resource.note ? (
        <p>
          <strong>{t.note}:</strong> {resource.note}
        </p>
      ) : null}
      {resource.href ? (
        <p>
          <a
            href={resource.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t.openLinkLabel} ${resource.title}`}
          >
            {t.openLink}
          </a>
        </p>
      ) : (
        <p className="gw-message" role="note">
          {t.noLink}
        </p>
      )}
      <form action={submit} className="gw-stack" aria-label={label(t.save)}>
        <ResourceFields
          idPrefix={`resource-${resource.id}`}
          errors={errors}
          errorText={{ ...t.errors, note: "" }}
          labels={{
            category: t.fields.category,
            title: t.fields.title,
            url: t.fields.url,
            extra: t.fields.description,
          }}
          extra="description"
          defaults={{
            category: resource.category,
            title: resource.title,
            url: resource.url,
            // A suggestion has no description yet; the member's note is a starting point.
            description: resource.description || resource.note || "",
          }}
        />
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
        {resource.flagged ? (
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

/** FR-8.7: adds a resource that goes live at once. */
export function AddResourceForm({ action }: { action: FormAction }) {
  const [state, submit, pending] = useActionState(action, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const message = failure(state);

  return (
    <form action={submit} className="gw-card gw-stack" aria-labelledby="add-resource-heading">
      <h2 id="add-resource-heading">{t.addTitle}</h2>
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
      <ResourceFields
        idPrefix="add-resource"
        errors={errors}
        errorText={{ ...t.errors, note: "" }}
        labels={{
          category: t.fields.category,
          title: t.fields.title,
          url: t.fields.url,
          extra: t.fields.description,
        }}
        extra="description"
        chooseCategory={text.resources.suggest.chooseCategory}
        urlHint={text.resources.suggest.urlHint}
      />
      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {t.add}
        </button>
      </div>
    </form>
  );
}
