import { redirect } from "next/navigation";
import { readSetupComplete } from "@/server/profile/commands";
import { SetupForm } from "@/ui/profile/SetupForm";
import { PublicFrame } from "@/ui/shell/PublicFrame";
import { text } from "@/ui/text";
import { setupAction } from "./actions";

export const metadata = { title: text.setup.title };

// First-time setup (FR-1.7, FR-1.9). Outside the signed-in shell on purpose: the shell sends
// members who have not finished setup here, so this page must not sit behind that check.
export default async function SetupPage() {
  if (await readSetupComplete()) redirect("/");
  return (
    <PublicFrame>
      <h1>{text.setup.title}</h1>
      <p>{text.setup.intro}</p>
      <SetupForm action={setupAction} />
    </PublicFrame>
  );
}
