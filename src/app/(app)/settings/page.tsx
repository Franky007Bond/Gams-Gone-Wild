import Link from "next/link";
import { readOwnProfileSettings } from "@/server/profile/commands";
import { SettingsForm } from "@/ui/profile/SettingsForm";
import { text } from "@/ui/text";
import { saveSettingsAction } from "./actions";

export const metadata = { title: text.settings.title };

export default async function SettingsPage() {
  const current = await readOwnProfileSettings();
  return (
    <div className="gw-stack">
      <h1>{text.settings.title}</h1>
      <p>{text.settings.explain}</p>
      {current ? (
        <SettingsForm action={saveSettingsAction} current={current} />
      ) : (
        <div className="gw-card gw-stack">
          <p>{text.settings.setupFirst}</p>
          <div className="gw-actions">
            <Link href="/setup" className="gw-button gw-button--primary">
              {text.settings.setupLink}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
