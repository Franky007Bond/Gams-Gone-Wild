"use client";

// Invite code and regeneration (FR-1.5, FR-1.6). Presentation only: the server checks the
// Organizer role (SC-001). The code is plain text, never markup (SC-010).
import { useActionState } from "react";
import type { InviteFormState } from "@/domain/members";
import { text } from "@/ui/text";

type Action = (previous: InviteFormState) => Promise<InviteFormState>;

const idle: InviteFormState = { status: "idle" };

export function InviteCodePanel({
  code,
  updatedAt,
  action,
}: {
  code: string;
  updatedAt: string;
  action: Action;
}) {
  const [state, submit, pending] = useActionState(action, idle);
  const t = text.members.invite;
  const failure =
    state.status === "forbidden"
      ? text.members.forbidden
      : state.status === "unavailable"
        ? text.members.errors.unavailable
        : null;

  return (
    <section aria-labelledby="invite-heading" className="gw-card">
      <h2 id="invite-heading">{t.title}</h2>
      <p>{t.explain}</p>
      <p>
        {t.current} <code data-testid="invite-code">{code}</code>
      </p>
      <p className="gw-hint">
        {t.updated} {updatedAt.slice(0, 10)}
      </p>
      <form action={submit}>
        <button type="submit" className="gw-button gw-button--secondary" disabled={pending}>
          {t.regenerate}
        </button>
        <p className="gw-hint">{t.regenerateNote}</p>
      </form>
      {state.status === "regenerated" ? <p role="status">{t.regenerated}</p> : null}
      {failure ? (
        <p className="gw-message" role="alert">
          {failure}
        </p>
      ) : null}
    </section>
  );
}
