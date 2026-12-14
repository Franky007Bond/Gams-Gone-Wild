// The group health overview (FR-10.6, FR-13.3, FR-13.7). Presentation only: every figure was
// computed on the server, and the inactive count arrives already bucketed (SC-019), so there is no
// smaller number in the page to show. Whole-group numbers only: no name, no list, no ranking.
import type { GroupHealthView } from "@/domain/health";
import { text } from "@/ui/text";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function GroupHealthCards({ view }: { view: GroupHealthView }) {
  const t = text.groupHealth;
  const inactive = view.inactive.kind === "count" ? view.inactive.count : t.fewerThan3;
  return (
    <div className="gw-stack">
      <section className="gw-card gw-stack" aria-labelledby="health-training-title">
        <h2 id="health-training-title">{t.sections.activity}</h2>
        <dl className="gw-stats">
          <Stat label={t.labels.activeThisWeek} value={view.activeThisWeek} />
          <Stat label={t.labels.sessionsThisWeek} value={view.sessionsThisWeek} />
          <Stat label={t.labels.hoursThisWeek} value={view.hoursThisWeek} />
          <Stat label={t.labels.sessionsTotal} value={view.sessionsTotal} />
          <Stat label={t.labels.hoursTotal} value={view.hoursTotal} />
        </dl>
      </section>
      <section className="gw-card gw-stack" aria-labelledby="health-crew-title">
        <h2 id="health-crew-title">{t.sections.crew}</h2>
        <dl className="gw-stats">
          <Stat label={t.labels.members} value={view.members} />
          <Stat label={t.labels.inactive} value={inactive} />
        </dl>
        <p className="gw-hint">{t.inactiveNote}</p>
      </section>
      <section className="gw-card gw-stack" aria-labelledby="health-content-title">
        <h2 id="health-content-title">{t.sections.content}</h2>
        <dl className="gw-stats">
          <Stat label={t.labels.pending} value={view.pendingContent} />
          <Stat label={t.labels.flagged} value={view.flaggedContent} />
        </dl>
      </section>
    </div>
  );
}
