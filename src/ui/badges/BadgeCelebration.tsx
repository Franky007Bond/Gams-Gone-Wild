"use client";

// The moment a badge is earned: the badge shown large, with confetti over the screen. Presentation
// only; which badges are new was decided by the server. Names render as text (SC-010). The confetti
// is decoration (aria-hidden, no pointer events). Its motion is CSS only (NFR-3.7): this component
// just places the pieces, and the global reduced-motion rule ends them at once, so the badge card
// carries the whole message on its own.
import type { CSSProperties } from "react";
import type { NewBadge } from "@/domain/activity";
import { text } from "@/ui/text";
import { BadgeIcon } from "@/ui/badges/BadgeIcon";

const PIECES = 64;
const COLORS = [
  "var(--gw-primary)",
  "var(--gw-accent-pink)",
  "var(--gw-accent-orange)",
  "var(--gw-sunrise-pink)",
  "var(--gw-sunrise-orange)",
  "#f5c518",
];

/** A repeatable pseudo-random number in [0, 1) for a piece and a purpose, so server and browser agree. */
function unit(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const PIECE_STYLES: CSSProperties[] = Array.from({ length: PIECES }, (_, i) => {
  const fromLeft = i % 2 === 0;
  const spread = 10 + unit(i, 1) * 40; // viewport width, in percent, that the piece drifts
  return {
    left: fromLeft ? "8%" : "92%",
    background: COLORS[i % COLORS.length],
    ["--dx" as string]: `${fromLeft ? spread : -spread}vw`,
    ["--up" as string]: `${35 + unit(i, 2) * 40}vh`,
    ["--down" as string]: `${5 + unit(i, 3) * 30}vh`,
    ["--turn" as string]: `${(unit(i, 4) - 0.5) * 1440}deg`,
    ["--delay" as string]: `${Math.round(unit(i, 5) * 400)}ms`,
  };
});

function Confetti() {
  return (
    <div className="gw-confetti" aria-hidden="true">
      {PIECE_STYLES.map((style, i) => (
        <span key={i} className="gw-confetti-piece" style={style} />
      ))}
    </div>
  );
}

export function BadgeCelebration({ badges }: { badges: readonly NewBadge[] }) {
  if (badges.length === 0) return null;
  return (
    <section className="gw-card gw-celebration" aria-labelledby="new-badges-title" role="status">
      <Confetti />
      <h2 id="new-badges-title">
        {badges.length === 1 ? text.badges.celebrationOne : text.badges.celebrationMany}
      </h2>
      <ul className="gw-celebration-list">
        {badges.map((badge) => (
          <li key={badge.key} className="gw-celebration-badge">
            <BadgeIcon badgeKey={badge.key} size={160} className="gw-celebration-icon" />
            <strong>{badge.name}</strong>
            {badge.group ? <span className="gw-hint">{text.badges.groupEarned}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
