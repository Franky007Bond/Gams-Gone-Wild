import { NewLinkForm } from "@/ui/access/AccessForms";
import { expiredLinkMessage } from "@/ui/access/messages";
import { newLinkAction } from "./actions";

export const metadata = { title: "Sign in to Gams Gone Wild" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ link?: string | string[] }>;
}) {
  const { link } = await searchParams;
  return (
    <main>
      <h1>Welcome back</h1>
      {link === "invalid" ? <p role="alert">{expiredLinkMessage}</p> : null}
      <p>Enter your email and Astro will send a fresh sign-in link.</p>
      <NewLinkForm action={newLinkAction} />
    </main>
  );
}
