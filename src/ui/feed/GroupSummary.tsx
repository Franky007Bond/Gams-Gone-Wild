// Group totals and highlights (FR-6.4-FR-6.6). Presentation only: every number comes from the
// server read model. Celebrates the group's effort and variety; nothing here names or ranks a
// member. Text only (SC-010).
import type { GroupSummaryView } from "@/domain/feed";
import { formatMeters, formatMinutes, formatWeekStart } from "@/ui/format";
import { text } from "@/ui/text";

export function GroupSummary({ summary }: { summary: GroupSummaryView }) {
  const { totals, highlights } = summary;
  const { mostVariedWeek, biggestComeback } = highlights;
  return (
    <section className="gw-stack" aria-labelledby="group-summary-title">
      <h2 id="group-summary-title">{text.feed.totalsTitle}</h2>
      <dl className="gw-card gw-stats">
        <div>
          <dt>{text.feed.totals.time}</dt>
          <dd>{formatMinutes(totals.totalMinutes)}</dd>
        </div>
        <div>
          <dt>{text.feed.totals.ascent}</dt>
          <dd>{formatMeters(totals.totalAscentM)}</dd>
        </div>
        <div>
          <dt>{text.feed.totals.sessions}</dt>
          <dd>{totals.sessions}</dd>
        </div>
      </dl>

      <h2 id="group-highlights-title">{text.feed.highlightsTitle}</h2>
      {mostVariedWeek === null && biggestComeback === null ? (
        <p className="gw-hint">{text.feed.highlightsEmpty}</p>
      ) : (
        <ul className="gw-list" aria-labelledby="group-highlights-title">
          {mostVariedWeek ? (
            <li className="gw-card">
              <h3>{text.feed.variedWeek}</h3>
              <p>
                {mostVariedWeek.types} {text.feed.variedWeekDetail}{" "}
                {formatWeekStart(mostVariedWeek.weekStart)}
              </p>
            </li>
          ) : null}
          {biggestComeback ? (
            <li className="gw-card">
              <h3>{text.feed.comeback}</h3>
              <p>
                {formatMinutes(biggestComeback.extraMinutes)} {text.feed.comebackDetail}{" "}
                {formatWeekStart(biggestComeback.weekStart)}
              </p>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
