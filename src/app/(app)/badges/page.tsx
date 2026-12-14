import Link from "next/link";
import { recordEvent } from "@/server/analytics/events";
import { readOwnShelf } from "@/server/badges/commands";
import { BadgeShelf } from "@/ui/badges/BadgeShelf";
import { text } from "@/ui/text";

export const metadata = { title: text.badges.title };

export default async function BadgesPage() {
  const view = await readOwnShelf();
  // FR-13.1: opening the shelf is counted by name only, after the member is verified.
  await recordEvent("badge_shelf_opened");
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
