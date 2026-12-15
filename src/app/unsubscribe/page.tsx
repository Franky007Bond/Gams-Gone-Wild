import Link from "next/link";
import { PublicFrame } from "@/ui/shell/PublicFrame";
import { text } from "@/ui/text";
import { unsubscribeAction } from "./actions";

export const metadata = { title: "Weekly email · Gams Gone Wild" };

type Params = { t?: string | string[]; result?: string | string[] };

// The link in the weekly email opens this page and changes nothing; the button does. A mail
// scanner that opens links therefore cannot switch a member's email off by accident.
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Params> }) {
  const { t, result } = await searchParams;
  const u = text.unsubscribe;

  if (result === "done") {
    return (
      <PublicFrame>
        <h1>{u.doneHeading}</h1>
        <p role="status">{u.doneBody}</p>
        <Link href="/">{u.signIn}</Link>
      </PublicFrame>
    );
  }
  if (result === "unavailable") {
    return (
      <PublicFrame>
        <h1>{u.unavailableHeading}</h1>
        <p role="alert">{u.unavailableBody}</p>
        <Link href="/">{u.signIn}</Link>
      </PublicFrame>
    );
  }
  if (typeof t !== "string" || t === "" || result !== undefined) {
    return (
      <PublicFrame>
        <h1>{u.invalidHeading}</h1>
        <p role="alert">{u.invalidBody}</p>
        <Link href="/">{u.signIn}</Link>
      </PublicFrame>
    );
  }
  return (
    <PublicFrame>
      <h1>{u.confirmHeading}</h1>
      <p>{u.confirmBody}</p>
      <form action={unsubscribeAction}>
        <input type="hidden" name="t" value={t} />
        <button type="submit" className="gw-button gw-button--primary">
          {u.confirmButton}
        </button>
      </form>
    </PublicFrame>
  );
}
