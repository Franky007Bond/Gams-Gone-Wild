// Group badges on the home screen (FR-5.6). Presentation only; names render as text (SC-010).
import Link from "next/link";
import type { GroupBadgeView } from "@/domain/badges";
import { text } from "@/ui/text";
import { BadgeIcon } from "@/ui/badges/BadgeIcon";

export function GroupBadges({ badges }: { badges: readonly GroupBadgeView[] }) {
  return (
    <section className="gw-stack" aria-labelledby="group-badges-title">
      <h2 id="group-badges-title">{text.badges.groupTitle}</h2>
      {badges.length === 0 ? (
        <p className="gw-hint">{text.badges.groupEmpty}</p>
      ) : (
        <ul className="gw-goals">
          {badges.map((badge) => (
            <li key={badge.key} className="gw-card gw-badge gw-badge--row">
              <BadgeIcon
                badgeKey={badge.key}
                size={72}
                className="gw-badge-icon gw-badge-icon--side"
              />
              <div className="gw-badge-text">
                <h3>{badge.name}</h3>
                <p>{badge.description}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="gw-actions">
        <Link href="/badges" className="gw-button gw-button--secondary">
          {text.badges.openShelf}
        </Link>
      </div>
    </section>
  );
}
