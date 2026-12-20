// The analysis screen body (REQ-010). Presentation only: every number and class (light, steady,
// strong, trend hint) was decided by the domain; this renders it as text, never as markup (SC-010).
import type { AnalysisView, ComparisonView } from "@/domain/training";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { BarSeriesChart, type BarPoint } from "@/ui/charts/BarSeriesChart";
import {
  addDaysIso,
  formatDateRange,
  formatDay,
  formatKm,
  formatMeters,
  formatMinutes,
  formatWeekStart,
} from "@/ui/format";
import { text } from "@/ui/text";

/** "Mon 14" for a day; "14–20 Dec" for a week. "Since the start" is cut to first activity - today. */
function barLabel(view: AnalysisView, start: string): string {
  if (view.bars.kind === "daily") return formatDay(start);
  const weekEnd = addDaysIso(start, 6);
  if (view.range === "all") {
    return formatDateRange(
      start < view.from ? view.from : start,
      weekEnd > view.today ? view.today : weekEnd,
    );
  }
  return formatDateRange(start, weekEnd);
}

function points(view: AnalysisView, pick: (b: AnalysisView["bars"]["buckets"][number]) => number) {
  return (format: (n: number) => string): BarPoint[] =>
    view.bars.buckets.map((bucket) => ({
      label: barLabel(view, bucket.start),
      value: pick(bucket),
      valueText: format(pick(bucket)),
    }));
}

function Comparison({ comparison }: { comparison: ComparisonView }) {
  if (!comparison.available) {
    return <AstroMoment message={text.progress.comparison.none} />;
  }
  const t = text.progress.comparison;
  return (
    <div className="gw-table-wrap">
      <table className="gw-table">
        <thead>
          <tr>
            <th scope="col">{t.week}</th>
            <th scope="col">{text.progress.metrics.time}</th>
            <th scope="col">{text.progress.metrics.distance}</th>
            <th scope="col">{text.progress.metrics.ascent}</th>
            <th scope="col">{t.load}</th>
          </tr>
        </thead>
        {comparison.weeks.map((week) => (
          <tbody key={week.weekStart}>
            <tr>
              <th scope="row">
                {formatWeekStart(week.weekStart)} · {t.you}
              </th>
              <td>{formatMinutes(week.own.minutes)}</td>
              <td>{formatKm(week.own.distanceKm)}</td>
              <td>{formatMeters(week.own.ascentM)}</td>
              <td>{week.own.load}</td>
            </tr>
            <tr>
              <th scope="row">
                {formatWeekStart(week.weekStart)} · {t.group}
              </th>
              {week.group ? (
                <>
                  <td>{formatMinutes(week.group.minutes)}</td>
                  <td>{formatKm(week.group.distanceKm)}</td>
                  <td>{formatMeters(week.group.ascentM)}</td>
                  <td>{week.group.load}</td>
                </>
              ) : (
                <td colSpan={4}>{t.noAverage}</td>
              )}
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function Analysis({ view }: { view: AnalysisView }) {
  const { load } = view;
  const emptyMessage = view.empty ? text.progress.empty[view.empty] : null;

  return (
    <div className="gw-stack">
      {emptyMessage ? (
        <AstroMoment message={emptyMessage} situation="empty" keepMessage />
      ) : (
        <>
          <dl className="gw-metrics">
            <div className="gw-card">
              <dt>{text.progress.metrics.sessions}</dt>
              <dd>{view.totals.sessions}</dd>
            </div>
            <div className="gw-card">
              <dt>{text.progress.metrics.time}</dt>
              <dd>{formatMinutes(view.totals.minutes)}</dd>
            </div>
            <div className="gw-card">
              <dt>{text.progress.metrics.distance}</dt>
              <dd>{formatKm(view.totals.distanceKm)}</dd>
            </div>
            <div className="gw-card">
              <dt>{text.progress.metrics.ascent}</dt>
              <dd>{formatMeters(view.totals.ascentM)}</dd>
            </div>
          </dl>

          <section className="gw-card gw-stack" aria-labelledby="bars-title">
            <h2 id="bars-title">
              {view.bars.kind === "daily"
                ? text.progress.charts.daily
                : text.progress.charts.weekly}
            </h2>
            <BarSeriesChart
              title={text.progress.charts.time}
              points={points(view, (b) => b.minutes)(formatMinutes)}
            />
            <BarSeriesChart
              title={text.progress.charts.distance}
              points={points(view, (b) => b.distanceKm)(formatKm)}
            />
            <BarSeriesChart
              title={text.progress.charts.ascent}
              points={points(view, (b) => b.ascentM)(formatMeters)}
            />
          </section>

          <section className="gw-card gw-stack" aria-labelledby="shares-title">
            <h2 id="shares-title">{text.progress.sharesTitle}</h2>
            <ul className="gw-shares">
              {view.shares.map((share) => (
                <li key={share.type}>
                  <span>{text.activity.types[share.type]}</span>{" "}
                  <strong>
                    {share.percent}% {text.progress.sharesOfTime}
                  </strong>{" "}
                  ({formatMinutes(share.minutes)})
                  <progress max={100} value={share.percent} aria-hidden="true" />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section className="gw-card gw-stack" aria-labelledby="load-title">
        <h2 id="load-title">{text.progress.load.title}</h2>
        <p>{text.progress.load.explain}</p>
        <p>
          {text.progress.load.value}: <strong>{load.currentLoad}</strong>
        </p>
        {load.label !== null && load.baselineLoad !== null && load.percentOfBaseline !== null ? (
          <p>
            <span className="gw-tag">{text.progress.load.labels[load.label]}</span>{" "}
            {load.percentOfBaseline}% {text.progress.load.percentOf} ({text.progress.load.baseline}:{" "}
            {Math.round(load.baselineLoad)}; {text.progress.load.weeksUsed} {load.weeksUsed}{" "}
            {load.weeksUsed === 1 ? text.progress.load.weekUnit : text.progress.load.weeksUnit})
          </p>
        ) : null}
        {load.estimated ? <p className="gw-hint">{text.progress.load.estimated}</p> : null}
        {load.trend !== "none" ? (
          <div className="gw-message gw-trend" role="note">
            <p>{text.progress.trend[load.trend]}</p>
            <p>{text.progress.trend.disclaimer}</p>
          </div>
        ) : null}
      </section>

      <AstroMoment message={text.progress.comments[view.comment]} />

      {view.comparison ? (
        <section className="gw-card gw-stack" aria-labelledby="comparison-title">
          <h2 id="comparison-title">{text.progress.comparison.title}</h2>
          <Comparison comparison={view.comparison} />
        </section>
      ) : null}
    </div>
  );
}
