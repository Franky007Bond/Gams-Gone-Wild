// The member's badge shelf (FR-5.5). Presentation only: which badges are earned and what comes
// next was decided by the domain. Names and descriptions come from the editable catalogue and
// render as text, never as markup (SC-010). Nothing here judges a badge not yet earned (FR-5.4).
import type { BadgeShelfView, BadgeTeaserView, EarnedBadgeView } from "@/domain/badges";
import { text } from "@/ui/text";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { BadgeIcon } from "@/ui/badges/BadgeIcon";

function EarnedItem({ badge }: { badge: EarnedBadgeView }) {
  return (
    <li className="gw-card gw-badge gw-badge--row">
      <BadgeIcon badgeKey={badge.key} size={72} className="gw-badge-icon gw-badge-icon--side" />
      <div className="gw-badge-text">
        <h3>{badge.name}</h3>
        <p>{badge.description}</p>
        <p className="gw-hint">
          {text.badges.families[badge.family]} · {text.badges.earnedOn}{" "}
          {badge.earnedAt.slice(0, 10)}
        </p>
      </div>
    </li>
  );
}

function TeaserItem({ badge }: { badge: BadgeTeaserView }) {
  return (
    <li className="gw-card gw-badge gw-badge--teaser">
      <h3>{badge.name}</h3>
      <p>{badge.description}</p>
      {badge.progress ? (
        <>
          <progress
            max={badge.progress.target}
            value={badge.progress.current}
            aria-label={`${text.badges.progressLabel} ${badge.name}`}
          />
          <p className="gw-hint">
            {badge.progress.current} {text.badges.of} {badge.progress.target}
          </p>
        </>
      ) : null}
    </li>
  );
}

export function BadgeShelf({ view }: { view: BadgeShelfView }) {
  return (
    <div className="gw-stack">
      <section className="gw-stack" aria-labelledby="badges-earned-title">
        <h2 id="badges-earned-title">{text.badges.earnedTitle}</h2>
        {view.earned.length === 0 ? (
          <AstroMoment message={text.badges.emptyEarned} situation="empty" keepMessage />
        ) : (
          <ul className="gw-goals">
            {view.earned.map((badge) => (
              <EarnedItem key={badge.key} badge={badge} />
            ))}
          </ul>
        )}
      </section>
      <section className="gw-stack" aria-labelledby="badges-next-title">
        <h2 id="badges-next-title">{text.badges.nextTitle}</h2>
        {view.teasers.length === 0 ? (
          <p className="gw-hint">{text.badges.emptyNext}</p>
        ) : (
          <ul className="gw-goals">
            {view.teasers.map((badge) => (
              <TeaserItem key={badge.key} badge={badge} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
