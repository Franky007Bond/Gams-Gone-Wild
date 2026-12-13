import Link from "next/link";
import { readChallengeAdmin } from "@/server/challenges/commands";
import { ChallengeCard, ChallengeHistory } from "@/ui/challenges/ChallengeCards";
import { ChallengeForm } from "@/ui/challenges/ChallengeForm";
import { text } from "@/ui/text";
import { endChallengeAction, startChallengeAction } from "./actions";

export const metadata = { title: text.challenge.admin.title };

// Organizer-only (FR-10.4). The role is read on the server; a member who is not an Organizer sees
// no challenge data and no form, and the write commands refuse them again (SC-001).
export default async function ChallengeAdminPage() {
  const { isOrganizer, view } = await readChallengeAdmin();
  if (!isOrganizer) {
    return (
      <div className="gw-stack">
        <h1>{text.challenge.admin.title}</h1>
        <p role="alert">{text.challenge.admin.forbidden}</p>
        <Link href="/" className="gw-button gw-button--tertiary">
          {text.challenge.admin.back}
        </Link>
      </div>
    );
  }
  const active = view.active;
  return (
    <div className="gw-stack">
      <h1>{text.challenge.admin.title}</h1>
      <p>{text.challenge.admin.explain}</p>
      <ChallengeCard view={view} />
      {active ? (
        <form action={endChallengeAction.bind(null, active.id)}>
          <button type="submit" className="gw-button gw-button--secondary">
            {text.challenge.admin.end}
          </button>
          <p className="gw-hint">{text.challenge.admin.endNote}</p>
        </form>
      ) : null}
      <ChallengeForm action={startChallengeAction} />
      <ChallengeHistory history={view.history} />
      <div className="gw-actions">
        <Link href="/" className="gw-button gw-button--tertiary">
          {text.challenge.admin.back}
        </Link>
      </div>
    </div>
  );
}
