"use client";

// Settings (FR-1.12): display name, avatar, weekly email, Quiet Astro, and group comparison.
// Presentation only: the server validates the input and changes only the caller's own rows
// (SC-001, SC-002).
import { useActionState } from "react";
import type { OwnSettingsView, ProfileFormState } from "@/domain/profile";
import { text } from "@/ui/text";
import { ProfileFields } from "./ProfileFields";

type Action = (previous: ProfileFormState, formData: FormData) => Promise<ProfileFormState>;

const idle: ProfileFormState = { status: "idle" };

export function SettingsForm({ action, current }: { action: Action; current: OwnSettingsView }) {
  const [state, submit, pending] = useActionState(action, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const typed = state.status === "invalid" || state.status === "unavailable" ? state.values : {};
  const t = text.settings;

  return (
    <form action={submit} className="gw-stack">
      {state.status === "saved" ? (
        <p className="gw-message" role="status">
          {t.saved}
        </p>
      ) : null}
      {state.status === "invalid" ? (
        <p className="gw-message" role="alert">
          {text.setup.errors.form}
        </p>
      ) : null}
      {state.status === "unavailable" ? (
        <p className="gw-message" role="alert">
          {text.setup.errors.unavailable}
        </p>
      ) : null}

      <section className="gw-card gw-stack" aria-labelledby="settings-profile">
        <h2 id="settings-profile">{t.profileLegend}</h2>
        <ProfileFields
          errors={errors}
          displayName={typed.displayName ?? current.profile.displayName}
          avatar={typed.avatar ?? current.profile.avatar.value}
        />

        <fieldset className="gw-fieldset">
          <legend>{t.preferencesLegend}</legend>
            <label className="gw-check">
            <input
              type="checkbox"
              name="weeklyEmail"
              defaultChecked={current.settings.weeklyEmailOptIn}
            />
            <span>{t.weeklyEmail}</span>
          </label>
          <label className="gw-check">
            <input type="checkbox" name="quietAstro" defaultChecked={current.settings.quietAstro} />
            <span>{t.quietAstro}</span>
          </label>
          <p className="gw-hint">{t.quietAstroHint}</p>
          <label className="gw-check">
            <input
              type="checkbox"
              name="groupComparison"
              defaultChecked={current.settings.groupComparison}
            />
            <span>{t.groupComparison}</span>
          </label>
          <p className="gw-hint">{t.groupComparisonHint}</p>
        </fieldset>
      </section>

      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {t.save}
        </button>
      </div>
    </form>
  );
}
