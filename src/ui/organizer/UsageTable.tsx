// The usage-analytics dashboard (FR-10.7, FR-13.1). Presentation only: every figure was counted
// and shaped on the server. There is nothing here that could name a person (SC-006): each row is
// an event label and three totals. The numbers sit in a table with headers, so they never depend
// on colour or a chart.
import type { UsageView } from "@/domain/usage";
import { text } from "@/ui/text";

export function UsageTable({ view }: { view: UsageView }) {
  const t = text.usageAnalytics;
  return (
    <div className="gw-stack">
      {view.groups.map((group) => (
        <section
          key={group.id}
          className="gw-card gw-stack"
          aria-labelledby={`usage-${group.id}-title`}
        >
          <h2 id={`usage-${group.id}-title`}>{t.groups[group.id]}</h2>
          <div className="gw-table-wrap">
            <table className="gw-table">
              <thead>
                <tr>
                  <th scope="col">{t.columns.event}</th>
                  <th scope="col">{t.columns.thisWeek}</th>
                  <th scope="col">{t.columns.last30Days}</th>
                  <th scope="col">{t.columns.total}</th>
                </tr>
              </thead>
              <tbody>
                {group.events.map((event) => (
                  <tr key={event.name}>
                    <th scope="row">{t.events[event.name]}</th>
                    <td>{event.thisWeek}</td>
                    <td>{event.last30Days}</td>
                    <td>{event.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
