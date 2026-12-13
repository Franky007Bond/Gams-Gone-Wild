"use client";

// Confirm-before-delete (FR-2.11). The delete request carries `confirmed=yes` only from the
// confirmation panel; the server refuses anything else (AC-05).
import { useActionState, useState } from "react";
import type { DeleteFormState } from "@/domain/activity";
import { text } from "@/ui/text";

type Action = (previous: DeleteFormState, formData: FormData) => Promise<DeleteFormState>;

const idle: DeleteFormState = { status: "idle" };

export function DeleteActivity({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const [asking, setAsking] = useState(false);

  const failure =
    state.status === "unavailable"
      ? text.activity.errors.unavailable
      : state.status === "not_found"
        ? text.activity.errors.notFound
        : null;

  if (!asking) {
    return (
      <div>
        <button
          type="button"
          className="gw-button gw-button--tertiary"
          onClick={() => setAsking(true)}
        >
          {text.activity.actions.delete}
        </button>
        {failure ? (
          <p className="gw-message" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form
      action={submit}
      role="alertdialog"
      aria-labelledby="delete-title"
      aria-describedby="delete-text"
      className="gw-card"
    >
      <h2 id="delete-title">{text.activity.deleteQuestion}</h2>
      <p id="delete-text">{text.activity.deleteExplain}</p>
      <input type="hidden" name="confirmed" value="yes" />
      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {text.activity.actions.confirmDelete}
        </button>
        <button
          type="button"
          className="gw-button gw-button--secondary"
          onClick={() => setAsking(false)}
        >
          {text.activity.actions.keep}
        </button>
      </div>
      {failure ? (
        <p className="gw-message" role="alert">
          {failure}
        </p>
      ) : null}
    </form>
  );
}
