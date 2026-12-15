import Link from "next/link";
import { readOrganizerHomeView } from "@/server/organizer/commands";
import { text } from "@/ui/text";

export const metadata = { title: text.organizerConsole.title };

// Organizer home (FR-10.1 to FR-10.7). The role is read on the server; a Member sees no counts
// and no tools, and every page and command behind these links checks the role again (SC-001).
export default async function OrganizerPage() {
  const result = await readOrganizerHomeView();
  const t = text.organizerConsole;
  if (result.status !== "ok") {
    return (
      <div className="gw-stack">
        <h1>{t.title}</h1>
        <p role="alert">{result.status === "forbidden" ? t.forbidden : t.loading}</p>
        <Link href="/" className="gw-button gw-button--tertiary">
          {text.challenge.admin.back}
        </Link>
      </div>
    );
  }
  const counts = result.view;
  const tools: ReadonlyArray<{ href: string; label: string }> = [
    { href: "/organizer/suggestions", label: t.tools.queue },
    { href: "/organizer/resources", label: t.tools.resources },
    { href: "/organizer/astro", label: t.tools.astro },
    { href: "/organizer/challenge", label: t.tools.challenge },
    { href: "/organizer/members", label: t.tools.members },
    { href: "/organizer/trek", label: t.tools.trek },
    { href: "/organizer/health", label: t.tools.health },
    { href: "/organizer/analytics", label: t.tools.analytics },
  ];
  return (
    <div className="gw-stack">
      <h1>{t.title}</h1>
      <p>{t.intro}</p>
      <section className="gw-card gw-stack" aria-labelledby="organizer-waiting-title">
        <h2 id="organizer-waiting-title">{t.waiting.title}</h2>
        <dl className="gw-stats">
          <div>
            <dt>{t.waiting.videosAndQuotes}</dt>
            <dd>{counts.pendingMotivation}</dd>
          </div>
          <div>
            <dt>{t.waiting.links}</dt>
            <dd>{counts.pendingResources}</dd>
          </div>
          <div>
            <dt>{t.waiting.reportedVideos}</dt>
            <dd>{counts.flaggedVideos}</dd>
          </div>
          <div>
            <dt>{t.waiting.reportedLinks}</dt>
            <dd>{counts.flaggedLinks}</dd>
          </div>
        </dl>
      </section>
      <nav aria-labelledby="organizer-tools-title" className="gw-stack">
        <h2 id="organizer-tools-title">{t.tools.title}</h2>
        <ul className="gw-list">
          {tools.map((tool) => (
            <li key={tool.href}>
              <Link href={tool.href} className="gw-button gw-button--secondary">
                {tool.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
