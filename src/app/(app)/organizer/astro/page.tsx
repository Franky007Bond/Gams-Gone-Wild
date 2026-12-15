import Link from "next/link";
import { readAstroAdminView } from "@/server/astro/commands";
import { AddAstroLineForm, AstroLineAdminItem } from "@/ui/astro/AstroLineAdmin";
import { text } from "@/ui/text";
import { addAstroLineAction, removeAstroLineAction, saveAstroLineAction } from "./actions";

export const metadata = { title: text.astroAdmin.title };

// Organizer-only (FR-12.6). The role is read on the server; a Member sees no content and no
// controls, and every write command refuses them again (SC-001, SC-016).
export default async function AstroAdminPage() {
  const result = await readAstroAdminView();
  const t = text.astroAdmin;
  const back = (
    <Link href="/organizer" className="gw-button gw-button--tertiary">
      {t.back}
    </Link>
  );
  if (result.status !== "ok") {
    return (
      <div className="gw-stack">
        <h1>{t.title}</h1>
        <p role="alert">{result.status === "forbidden" ? t.forbidden : t.loading}</p>
        {back}
      </div>
    );
  }
  const { lines, coverage } = result.overview;
  return (
    <div className="gw-stack">
      <h1>{t.title}</h1>
      <p>{t.intro}</p>
      <section className="gw-card gw-stack" aria-labelledby="astro-coverage-title">
        <h2 id="astro-coverage-title">{t.coverageTitle}</h2>
        <ul className="gw-list">
          {coverage.map((row) => (
            <li key={row.situation}>
              {t.coverageRow(t.situations[row.situation], row.live, row.minimum)}
              {row.live < row.minimum ? ` — ${t.coverageShort}` : ""}
            </li>
          ))}
        </ul>
      </section>
      {coverage.map((row) => {
        const own = lines.filter((line) => line.situation === row.situation);
        return (
          <section
            key={row.situation}
            aria-labelledby={`astro-${row.situation}`}
            className="gw-stack"
          >
            <h2 id={`astro-${row.situation}`}>{t.situations[row.situation]}</h2>
            <ul className="gw-list">
              {own.map((line) => (
                <AstroLineAdminItem
                  key={line.id}
                  line={line}
                  actions={{
                    save: saveAstroLineAction.bind(null, line.id),
                    remove: removeAstroLineAction.bind(null, line.id),
                  }}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <AddAstroLineForm action={addAstroLineAction} />
      <div className="gw-actions">{back}</div>
    </div>
  );
}
