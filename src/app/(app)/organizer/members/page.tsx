import Link from "next/link";
import { readMemberAdminView } from "@/server/members/commands";
import { InviteCodePanel } from "@/ui/members/InviteCodePanel";
import { MemberRow } from "@/ui/members/MemberRow";
import { text } from "@/ui/text";
import { regenerateInviteAction, removeMemberAction } from "./actions";

export const metadata = { title: text.members.title };

// Organizer-only (FR-1.13, FR-1.5). The role is read on the server; a Member sees no member data
// and no controls, and every write command refuses them again (SC-001, SC-018).
export default async function MembersAdminPage() {
  const result = await readMemberAdminView();
  const back = (
    <Link href="/" className="gw-button gw-button--tertiary">
      {text.members.back}
    </Link>
  );
  if (result.status !== "ok") {
    return (
      <div className="gw-stack">
        <h1>{text.members.title}</h1>
        <p role="alert">
          {result.status === "forbidden" ? text.members.forbidden : text.members.loading}
        </p>
        {back}
      </div>
    );
  }
  const { view } = result;
  return (
    <div className="gw-stack">
      <h1>{text.members.title}</h1>
      <InviteCodePanel
        code={view.inviteCode}
        updatedAt={view.inviteCodeUpdatedAt}
        action={regenerateInviteAction}
      />
      <section aria-labelledby="members-heading" className="gw-stack">
        <h2 id="members-heading">{text.members.listTitle}</h2>
        <ul className="gw-list">
          {view.members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              action={removeMemberAction.bind(null, member.id)}
            />
          ))}
        </ul>
      </section>
      <div className="gw-actions">{back}</div>
    </div>
  );
}
