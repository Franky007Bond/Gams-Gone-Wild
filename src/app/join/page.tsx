import { JoinForm } from "@/ui/access/AccessForms";
import { PublicFrame } from "@/ui/shell/PublicFrame";
import { joinAction } from "./actions";

export const metadata = { title: "Join Gams Gone Wild" };

export default function JoinPage() {
  return (
    <PublicFrame>
      <h1>Join the group</h1>
      <p>Enter your email and the invite code from your Organizer. No password needed.</p>
      <JoinForm action={joinAction} />
    </PublicFrame>
  );
}
