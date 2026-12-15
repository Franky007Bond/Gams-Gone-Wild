import Link from "next/link";
import { readOwnActivities } from "@/server/activities/commands";
import { ActivitySummary } from "@/ui/activities/ActivitySummary";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";

export const metadata = { title: text.activity.listTitle };

export default async function ActivitiesPage() {
  const activities = await readOwnActivities();
  return (
    <>
      <h1>{text.activity.listTitle}</h1>
      {activities.length === 0 ? (
        <div className="gw-stack">
          <AstroMoment message={text.activity.emptyList} situation="empty" keepMessage />
          <div className="gw-actions">
            <Link href="/log" className="gw-button gw-button--primary">
              {text.activity.actions.logFirst}
            </Link>
          </div>
        </div>
      ) : (
        <ul className="gw-list">
          {activities.map((activity) => (
            <li key={activity.id} className="gw-card">
              <ActivitySummary activity={activity} />
              <Link href={`/activities/${activity.id}`} className="gw-button gw-button--secondary">
                {text.activity.actions.edit}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
