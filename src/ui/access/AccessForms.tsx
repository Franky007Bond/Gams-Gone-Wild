"use client";

// Access forms styled with the shared design tokens (globals.css).
import { useActionState } from "react";
import type { AccessFormState } from "@/domain/access";
import { joinMessages, newLinkMessages } from "./messages";

type Action = (previous: AccessFormState, formData: FormData) => Promise<AccessFormState>;

const idle: AccessFormState = { status: "idle" };

export function JoinForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const message = joinMessages[state.status];
  return (
    <form action={submit}>
      <label className="gw-field">
        Email
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label className="gw-field">
        Invite code
        <input name="inviteCode" type="text" autoComplete="off" required maxLength={128} />
      </label>
      <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
        Send my sign-in link
      </button>
      {message ? (
        <p
          className="gw-message"
          role={state.status === "sent" ? "status" : "alert"}
          data-status={state.status}
        >
          {message}
        </p>
      ) : null}
    </form>
  );
}

export function NewLinkForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const message = newLinkMessages[state.status];
  return (
    <form action={submit}>
      <label className="gw-field">
        Email
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
        Send me a new link
      </button>
      {message ? (
        <p
          className="gw-message"
          role={state.status === "sent" ? "status" : "alert"}
          data-status={state.status}
        >
          {message}
        </p>
      ) : null}
    </form>
  );
}
