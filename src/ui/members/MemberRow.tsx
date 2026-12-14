"use client";

// One member in the Organizer list, with confirm-before-remove (FR-1.13, FR-1.14). The removal
// request carries `confirmed=yes` only from the confirmation panel; the server refuses anything
// else and re-checks the Organizer role (SC-001, SC-018). Names render as text, never markup.
import { useActionState, useState } from "react";
import { isRemovable, type MemberItem, type RemoveMemberFormState } from "@/domain/members";
import { text } from "@/ui/text";

type Action = (
  previous: RemoveMemberFormState,
  formData: FormData,
) => Promise<RemoveMemberFormState>;

const idle: RemoveMemberFormState = { status: "idle" };

export function MemberRow({ member, action }: { member: MemberItem; action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const [asking, setAsking] = useState(false);
  const t = text.members;
  const symbol =
    member.avatar.kind === "emoji" ? member.avatar.value : member.displayName.slice(0, 1);

  const failure =
    state.status === "forbidden"
      ? t.forbidden
      : state.status === "not_found"
        ? t.errors.notFound
        : state.status === "not_removable"
          ? t.errors.notRemovable
          : state.status === "unavailable"
            ? t.errors.unavailable
            : null;

  return (
    <li className="gw-stack">
      <div className="gw-actions">
        <span className="gw-avatar" aria-hidden="true">
          {symbol}
        </span>
        <span>
          {member.displayName}
          {member.isYou ? ` ${t.you}` : ""}
          {member.isOrganizer ? ` (${t.organizer})` : ""}
        </span>
        <span className="gw-hint">
          {t.joined} {member.joinedAt.slice(0, 10)}
        </span>
        {isRemovable(member) && !asking ? (
          <button
            type="button"
            className="gw-button gw-button--tertiary"
            aria-label={`${t.remove.action} ${member.displayName}`}
            onClick={() => setAsking(true)}
          >
            {t.remove.action}
          </button>
        ) : null}
      </div>
      {asking ? (
        <form
          action={submit}
          role="alertdialog"
          aria-labelledby={`remove-title-${member.id}`}
          aria-describedby={`remove-text-${member.id}`}
          className="gw-card"
        >
          <h3 id={`remove-title-${member.id}`}>{t.remove.question}</h3>
          <p id={`remove-text-${member.id}`}>{t.remove.explain}</p>
          <input type="hidden" name="confirmed" value="yes" />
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
      ) : null}
      {failure ? (
        <p className="gw-message" role="alert">
          {failure}
        </p>
      ) : null}
    </li>
  );
}
