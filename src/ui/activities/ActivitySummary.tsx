import type { OwnActivityView } from "@/domain/views";
import { text } from "@/ui/text";
import { formatDate, formatKm } from "./messages";

// One of the member's own activities as a summary. Every member-entered string, notes included,
// renders as text and never as markup (SC-010). Explicit props only (SC-011).
export function ActivitySummary({ activity }: { activity: OwnActivityView }) {
  const numbers = [`${activity.durationMinutes} min`];
  if (activity.distanceKm !== null) numbers.push(`${formatKm(activity.distanceKm)} km`);
  if (activity.elevationGainM !== null) numbers.push(`${activity.elevationGainM} m ascent`);

  return (
    <>
      <h2>{text.activity.types[activity.type]}</h2>
      <p>
        {formatDate(activity.date)} · {numbers.join(" · ")}
      </p>
      {activity.notes ? <p>{activity.notes}</p> : null}
      <ul className="gw-tags">
        {activity.imported ? <li className="gw-tag">{text.activity.tags.imported}</li> : null}
        {activity.effortEstimated ? (
          <li className="gw-tag">{text.activity.tags.estimated}</li>
        ) : null}
        {activity.onlyTotals ? <li className="gw-tag">{text.activity.tags.onlyTotals}</li> : null}
      </ul>
    </>
  );
}
