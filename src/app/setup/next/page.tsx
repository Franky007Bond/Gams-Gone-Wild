import Link from "next/link";
import { redirect } from "next/navigation";
import { saveGoalAction } from "@/app/(app)/goals/actions";
import { readSetupComplete } from "@/server/profile/commands";
import { GoalForm } from "@/ui/goals/GoalForm";
import { PublicFrame } from "@/ui/shell/PublicFrame";
import { text } from "@/ui/text";

export const metadata = { title: text.setup.next.title };

// The optional first steps (FR-1.10): a weekly goal and installing the app. The weekly email
// choice is on the setup form itself. Nothing here is required: every step has a skip, and skipping
// stores nothing, so the account is fully usable either way (AC-02).
export default async function SetupNextPage() {
  if (!(await readSetupComplete())) redirect("/setup");
  const t = text.setup.next;
  return (
    <PublicFrame>
      <h1>{t.title}</h1>
      <p>{t.intro}</p>

      <section className="gw-stack" aria-labelledby="setup-goal">
        <h2 id="setup-goal">{t.goalTitle}</h2>
        <GoalForm action={saveGoalAction} />
        <div className="gw-actions">
          <Link href="/" className="gw-button gw-button--tertiary">
            {t.skipStep}
          </Link>
        </div>
      </section>

      <section className="gw-stack" aria-labelledby="setup-install">
        <h2 id="setup-install">{t.installTitle}</h2>
        <p>{t.installBody}</p>
        <div className="gw-actions">
          <Link href="/" className="gw-button gw-button--tertiary">
            {t.skipStep}
          </Link>
        </div>
      </section>

      <div className="gw-actions">
        <Link href="/" className="gw-button gw-button--primary">
          {t.done}
        </Link>
      </div>
    </PublicFrame>
  );
}
