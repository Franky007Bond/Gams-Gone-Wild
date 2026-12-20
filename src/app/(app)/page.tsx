import Link from "next/link";
import type { GroupBadgeView } from "@/domain/badges";
import type { ChallengesView } from "@/domain/challenges";
import type { GoalsView } from "@/domain/goals";
import { getCurrentMember } from "@/server/access/commands";
import { readGroupBadgesIfSignedIn } from "@/server/badges/commands";
import { readChallengesIfSignedIn } from "@/server/challenges/commands";
import type { FeedItemView, GroupSummaryView } from "@/domain/feed";
import { readGoalsIfSignedIn } from "@/server/goals/commands";
import { readGroupSummaryIfSignedIn, readRecentFeedIfSignedIn } from "@/server/feed/commands";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { GroupBadges } from "@/ui/badges/GroupBadges";
import { ChallengeCard } from "@/ui/challenges/ChallengeCards";
import { FeedList } from "@/ui/feed/FeedList";
import { GroupSummary } from "@/ui/feed/GroupSummary";
import { GoalCards } from "@/ui/goals/GoalCards";
import { text } from "@/ui/text";
import type { TrekCountdownView } from "@/domain/trek";
import { readCountdownIfSignedIn } from "@/server/trek/commands";
import { CountdownCard } from "@/ui/trek/CountdownCard";

// Each section is read on its own: one failing must not take the whole home screen down, so a
// failure shows a gentle note for that section only.
async function attempt<T>(
  read: () => Promise<T | null>,
): Promise<{ value: T | null; failed: boolean }> {
  try {
    return { value: await read(), failed: false };
  } catch {
    return { value: null, failed: true };
  }
}

// Home screen shell. The rest of the home screen belongs to later requirements; the goal cards
// are REQ-011 (FR-4.16), the group badges and challenge progress REQ-012 (FR-5.6, FR-4.21).
// Without a session the shell shows none of these sections.
export default async function HomePage() {
  const [member, countdown, goals, badges, challenge, summary, feed] = await Promise.all([
    attempt(getCurrentMember),
    attempt<TrekCountdownView>(readCountdownIfSignedIn),
    attempt<GoalsView>(readGoalsIfSignedIn),
    attempt<GroupBadgeView[]>(readGroupBadgesIfSignedIn),
    attempt<ChallengesView>(readChallengesIfSignedIn),
    attempt<GroupSummaryView>(readGroupSummaryIfSignedIn),
    attempt<FeedItemView[]>(readRecentFeedIfSignedIn),
  ]);

  return (
    <>
      <h1>{text.appName}</h1>
      <AstroMoment message={text.homePlaceholder} situation="home" />
      {member.value ? (
        <section className="gw-card gw-stack" aria-labelledby="home-motivation-title">
          <h2 id="home-motivation-title">{text.motivation.title}</h2>
          <p>{text.motivation.homeHint}</p>
          <div className="gw-actions">
            <Link href="/motivation" className="gw-button gw-button--primary">
              {text.motivation.homeButton}
            </Link>
          </div>
        </section>
      ) : null}
      {countdown.value ? <CountdownCard view={countdown.value} /> : null}
      {countdown.failed ? (
        <p className="gw-message" role="status">
          {text.countdown.loading}
        </p>
      ) : null}
      <div className="gw-pair">
        <div className="gw-stack">
          {goals.value ? <GoalCards view={goals.value} /> : null}
          {goals.failed ? (
            <p className="gw-message" role="status">
              {text.goals.errors.loading}
            </p>
          ) : null}
        </div>
        <div className="gw-stack">
          {challenge.value ? <ChallengeCard view={challenge.value} /> : null}
          {challenge.failed ? (
            <p className="gw-message" role="status">
              {text.challenge.loading}
            </p>
          ) : null}
        </div>
      </div>
      {badges.value ? <GroupBadges badges={badges.value} /> : null}
      {badges.failed ? (
        <p className="gw-message" role="status">
          {text.badges.loading}
        </p>
      ) : null}
      {summary.value ? <GroupSummary summary={summary.value} /> : null}
      {summary.failed ? (
        <p className="gw-message" role="status">
          {text.feed.summaryLoading}
        </p>
      ) : null}
      {feed.value ? (
        <section className="gw-stack" aria-labelledby="home-feed-title">
          <h2 id="home-feed-title">{text.feed.homeTitle}</h2>
          <FeedList items={feed.value} compact />
        </section>
      ) : null}
      {feed.failed ? (
        <p className="gw-message" role="status">
          {text.feed.loading}
        </p>
      ) : null}
    </>
  );
}
