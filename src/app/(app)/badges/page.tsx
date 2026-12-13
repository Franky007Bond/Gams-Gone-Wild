import Link from "next/link";
import { readOwnShelf } from "@/server/badges/commands";
import { BadgeShelf } from "@/ui/badges/BadgeShelf";
import { text } from "@/ui/text";

export const metadata = { title: text.badges.title };

export default async function BadgesPage() {
  const view = await readOwnShelf();
  return (
    <div className="gw-stack">
      <h1>{text.badges.title}</h1>
      <p>{text.badges.explain}</p>
      <BadgeShelf view={view} />
      <div className="gw-actions">
        <Link href="/" className="gw-button gw-button--tertiary">
          {text.badges.backHome}
        </Link>
      </div>
    </div>
  );
}
