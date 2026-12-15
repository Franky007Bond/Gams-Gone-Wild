// Group challenge progress and history (FR-4.21, FR-4.24). Presentation only: progress and
// "reached" were decided by the domain, and the numbers are the group's combined totals, never a
// member's. Text only (SC-010).
import type { ChallengeMetric, ChallengeView, ChallengesView } from "@/domain/challenges";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";

function value(metric: ChallengeMetric, amount: number): string {
  return metric === "sessions" ? `${amount}` : `${amount} ${text.challenge.units[metric]}`;
}

function Progress({ challenge }: { challenge: ChallengeView }) {
  const name = text.challenge.metrics[challenge.metric];
  return (
    <div className="gw-card gw-goal">
      <div className="gw-goal-head">
        <h3>{name}</h3>
      </div>
      <progress
        max={100}
        value={Math.min(challenge.percent, 100)}
        aria-label={`${text.challenge.progressLabel} ${name}`}
      />
      <p>
        {value(challenge.metric, challenge.current)} {text.challenge.of}{" "}
        {value(challenge.metric, challenge.target)} · {challenge.percent}%{" "}
        {text.challenge.percentLabel}
      </p>
      <p className="gw-hint">
        {text.challenge.period} {challenge.periodStart} {text.challenge.until} {challenge.periodEnd}
      </p>
      {challenge.reached ? <p className="gw-message">{text.challenge.reached}</p> : null}
      {challenge.periodOver && challenge.status === "active" ? (
        <p className="gw-hint">{text.challenge.periodOver}</p>
      ) : null}
    </div>
  );
}

/** The active challenge for the home screen. */
export function ChallengeCard({ view }: { view: ChallengesView }) {
  return (
    <section className="gw-stack" aria-labelledby="challenge-home-title">
      <h2 id="challenge-home-title">{text.challenge.title}</h2>
      {view.active ? (
        <Progress challenge={view.active} />
      ) : (
        <AstroMoment message={text.challenge.homeEmpty} situation="empty" keepMessage />
      )}
    </section>
  );
}

/** Ended challenges, newest first (FR-4.24). */
export function ChallengeHistory({ history }: { history: readonly ChallengeView[] }) {
  return (
    <section className="gw-stack" aria-labelledby="challenge-history-title">
      <h2 id="challenge-history-title">{text.challenge.historyTitle}</h2>
      {history.length === 0 ? (
        <p className="gw-hint">{text.challenge.historyEmpty}</p>
      ) : (
        <ul className="gw-goals">
          {history.map((challenge) => (
            <li key={challenge.id} className="gw-card gw-goal">
              <h3>{text.challenge.metrics[challenge.metric]}</h3>
              <p>
                {value(challenge.metric, challenge.current)} {text.challenge.of}{" "}
                {value(challenge.metric, challenge.target)}
              </p>
              <p className="gw-hint">
                {challenge.periodStart} {text.challenge.until} {challenge.periodEnd} ·{" "}
                {challenge.reached
                  ? text.challenge.historyReached
                  : text.challenge.historyNotReached}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
