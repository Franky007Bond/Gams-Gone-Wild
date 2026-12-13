// Group badges on the home screen (FR-5.6). Presentation only; text only (SC-010).
import Link from "next/link";
import type { GroupBadgeView } from "@/domain/badges";
import { text } from "@/ui/text";

export function GroupBadges({ badges }: { badges: readonly GroupBadgeView[] }) {
  return (
    <section className="gw-stack" aria-labelledby="group-badges-title">
      <h2 id="group-badges-title">{text.badges.groupTitle}</h2>
      {badges.length === 0 ? (
        <p className="gw-hint">{text.badges.groupEmpty}</p>
      ) : (
        <ul className="gw-goals">
          {badges.map((badge) => (
            <li key={badge.key} className="gw-card gw-badge">
              <h3>{badge.name}</h3>
              <p>{badge.description}</p>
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
