// The group feed (FR-6.1-FR-6.3, FR-6.7, FR-6.8). Presentation only. The actions come in as props
// from the page, so this component never imports server code. Every member-entered string, notes
// and names included, renders as text and never as markup (SC-010). Another member's only-totals
// activity arrives from the server without type and notes; it shows the numbers alone.
import Link from "next/link";
import { REACTION_KEYS, type FeedItemView } from "@/domain/feed";
import { formatDate } from "@/ui/activities/messages";
import { formatKm } from "@/ui/format";
import { text } from "@/ui/text";

type CheerAction = (activityId: string, formData: FormData) => void | Promise<void>;
type RemoveAction = (activityId: string) => void | Promise<void>;

function numbersOf(item: FeedItemView): string {
  const { activity } = item;
  const parts = [`${activity.durationMinutes} min`];
  if (activity.distanceKm !== null) parts.push(formatKm(activity.distanceKm));
  if (activity.elevationGainM !== null) parts.push(`${activity.elevationGainM} m ascent`);
  return parts.join(" · ");
}

function Avatar({ item }: { item: FeedItemView }) {
  const avatar = item.member?.avatar;
  const name = item.member?.displayName ?? text.feed.unknownMember;
  const symbol = avatar?.kind === "emoji" ? avatar.value : name.slice(0, 1).toUpperCase();
  return (
    <span className="gw-avatar" aria-hidden="true">
      {symbol}
    </span>
  );
}

function CheerControls({
  item,
  cheerAction,
  removeAction,
}: {
  item: FeedItemView;
  cheerAction: CheerAction;
  removeAction: RemoveAction;
}) {
  const { cheers, activity } = item;
  const received = REACTION_KEYS.filter((key) => cheers.counts[key] > 0);
  return (
    <div className="gw-stack">
      {received.length > 0 ? (
        <ul className="gw-tags" aria-label={text.feed.receivedCheers}>
          {received.map((key) => (
            <li key={key} className="gw-tag">
              {text.feed.cheers[key]} {cheers.counts[key]}
            </li>
          ))}
        </ul>
      ) : null}
      {cheers.canCheer ? (
        <>
          <form
            action={cheerAction.bind(null, activity.id)}
            className="gw-actions"
            aria-label={`${text.feed.cheerGroup}: ${numbersOf(item)}`}
          >
            {REACTION_KEYS.map((key) => (
              <button
                key={key}
                type="submit"
                name="reaction"
                value={key}
                aria-pressed={cheers.mine === key}
                className={`gw-button ${cheers.mine === key ? "gw-button--primary" : "gw-button--secondary"}`}
              >
                {text.feed.cheers[key]}
              </button>
            ))}
          </form>
          {cheers.mine ? (
            <form action={removeAction.bind(null, activity.id)}>
              <button type="submit" className="gw-button gw-button--tertiary">
                {text.feed.removeCheer}
              </button>
            </form>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function FeedList({
  items,
  cheerAction,
  removeAction,
  compact = false,
}: {
  items: readonly FeedItemView[];
  /** Both are required for cheer buttons; the compact home list needs neither. */
  cheerAction?: CheerAction;
  removeAction?: RemoveAction;
  /** The home screen lists entries without cheer buttons and links on to the feed. */
  compact?: boolean;
}) {
  if (items.length === 0) return <p className="gw-hint">{text.feed.empty}</p>;
  return (
    <ul className="gw-list">
      {items.map((item) => {
        const { activity } = item;
        const name = item.member?.displayName ?? text.feed.unknownMember;
        return (
          <li key={activity.id} className="gw-card">
            <div className="gw-feed-head">
              <Avatar item={item} />
              <div>
                <h3>{name}</h3>
                <p>
                  {activity.type ? `${text.activity.types[activity.type]} · ` : ""}
                  {formatDate(activity.date)}
                </p>
              </div>
            </div>
            <p>{numbersOf(item)}</p>
            {activity.numbersOnly ? <p className="gw-hint">{text.feed.hiddenDetails}</p> : null}
            {activity.notes ? <p>{activity.notes}</p> : null}
            <ul className="gw-tags">
              {activity.imported ? <li className="gw-tag">{text.activity.tags.imported}</li> : null}
              {!item.cheers.canCheer ? <li className="gw-tag">{text.feed.ownActivity}</li> : null}
            </ul>
            {cheerAction && removeAction && !compact ? (
              <CheerControls item={item} cheerAction={cheerAction} removeAction={removeAction} />
            ) : item.cheers.total > 0 ? (
              <p className="gw-hint">
                {item.cheers.total} {text.feed.cheerCount}
              </p>
            ) : null}
          </li>
        );
      })}
      {compact ? (
        <li>
          <Link href="/feed" className="gw-button gw-button--secondary">
            {text.feed.openFeed}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}
