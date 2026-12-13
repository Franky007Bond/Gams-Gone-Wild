import type { FeedItemView, GroupSummaryView } from "@/domain/feed";
import { readOwnFeed, readOwnGroupSummary } from "@/server/feed/commands";
import { FeedList } from "@/ui/feed/FeedList";
import { GroupSummary } from "@/ui/feed/GroupSummary";
import { text } from "@/ui/text";
import { cheerAction, removeCheerAction } from "./actions";

export const metadata = { title: text.feed.title };

// Each part is read on its own: the totals failing must not hide the feed, and the other way round.
async function attempt<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

export default async function FeedPage() {
  const [items, summary] = await Promise.all([
    attempt<FeedItemView[]>(readOwnFeed),
    attempt<GroupSummaryView>(readOwnGroupSummary),
  ]);
  return (
    <>
      <h1>{text.feed.title}</h1>
      {summary ? (
        <GroupSummary summary={summary} />
      ) : (
        <p className="gw-message" role="status">
          {text.feed.summaryLoading}
        </p>
      )}
      {items ? (
        <FeedList items={items} cheerAction={cheerAction} removeAction={removeCheerAction} />
      ) : (
        <p className="gw-message" role="status">
          {text.feed.loading}
        </p>
      )}
    </>
  );
}
