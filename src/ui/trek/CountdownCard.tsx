// The trek countdown for the home screen (FR-9.6). Presentation only: the server decided whether
// there is a countdown (FR-9.7). It shows time left and one Astro line, and no route, distance, or
// ascent target (FR-9.8). Text only (SC-010).
import type { TrekCountdownView } from "@/domain/trek";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";

function remaining(view: TrekCountdownView): string {
  const t = text.countdown;
  if (view.days === 0) return t.today;
  if (view.weeks >= 1) return `${view.weeks} ${view.weeks === 1 ? t.week : t.weeks}`;
  return `${view.days} ${view.days === 1 ? t.day : t.days}`;
}

export function CountdownCard({ view }: { view: TrekCountdownView }) {
  return (
    <section className="gw-stack" aria-labelledby="home-countdown-title">
      <h2 id="home-countdown-title">{text.countdown.title}</h2>
      <p>
        <strong>{remaining(view)}</strong>
      </p>
      <AstroMoment message={text.countdown.pep} situation="countdown" />
    </section>
  );
}
