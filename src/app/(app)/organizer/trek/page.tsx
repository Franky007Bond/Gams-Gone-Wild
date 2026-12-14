import Link from "next/link";
import { readTrekSettingView } from "@/server/trek/commands";
import { TrekDateForm } from "@/ui/organizer/TrekDateForm";
import { text } from "@/ui/text";
import { saveTrekDateAction } from "./actions";

export const metadata = { title: text.trekDate.title };

// Organizer-only (FR-9.5, FR-10.5). The role is read on the server; a Member sees no date and no
// form, and the write command refuses them again (SC-001).
export default async function TrekDatePage() {
  const result = await readTrekSettingView();
  const back = (
    <Link href="/organizer" className="gw-button gw-button--tertiary">
      {text.organizerConsole.back}
    </Link>
  );
  if (result.status !== "ok") {
    return (
      <div className="gw-stack">
        <h1>{text.trekDate.title}</h1>
        <p role="alert">
          {result.status === "forbidden"
            ? text.organizerConsole.forbidden
            : text.organizerConsole.loading}
        </p>
        {back}
      </div>
    );
  }
  return (
    <div className="gw-stack">
      <h1>{text.trekDate.title}</h1>
      <p>{text.trekDate.explain}</p>
      <TrekDateForm action={saveTrekDateAction} current={result.date} />
      <div className="gw-actions">{back}</div>
    </div>
  );
}
