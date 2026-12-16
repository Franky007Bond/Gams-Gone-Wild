"use client";

// First-time setup (FR-1.7-FR-1.10): name, avatar, the privacy note with its required
// acknowledgement, and the optional weekly email. Presentation only: the server validates every
// field and refuses setup without the acknowledgement (SC-002). The privacy note is the approved
// wording from _docs/PRIVACY_NOTICE.md (OD-010).
import { useActionState } from "react";
import type { ProfileFormState } from "@/domain/profile";
import { text } from "@/ui/text";
import { ProfileFields } from "./ProfileFields";

type Action = (previous: ProfileFormState, formData: FormData) => Promise<ProfileFormState>;

const idle: ProfileFormState = { status: "idle" };

export function PrivacyNote() {
  const t = text.setup.privacy;
  return (
    <section
      className="gw-note gw-stack"
      aria-labelledby="privacy-title"
      data-privacy-note="approved"
    >
      <h2 id="privacy-title">{t.title}</h2>
      <p>{t.updated}</p>
      {t.sections.map((section) => (
        <div key={section.heading} className="gw-stack">
          <h3>{section.heading}</h3>
          {section.blocks.map((block) =>
            typeof block === "string" ? (
              <p key={block}>{block}</p>
            ) : (
              <ul key={block.join("|")}>
                {block.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ),
          )}
        </div>
      ))}
    </section>
  );
}

export function SetupForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "invalid" || state.status === "unavailable" ? state.values : {};
  const privacyError = errors.privacy ? text.setup.errors.privacy : undefined;

  return (
    <form action={submit} className="gw-stack">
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

      <ProfileFields errors={errors} displayName={values.displayName} avatar={values.avatar} />

      <PrivacyNote />
      <label className="gw-check">
        <input
          type="checkbox"
          name="privacyAcknowledged"
          required
          aria-invalid={privacyError ? true : undefined}
          aria-describedby={privacyError ? "privacy-error" : undefined}
        />
        <span>{text.setup.privacy.acknowledge}</span>
      </label>
      {privacyError ? (
        <p id="privacy-error" className="gw-field-error">
          {privacyError}
        </p>
      ) : null}

      <fieldset className="gw-fieldset">
        <legend>{text.setup.emailLegend}</legend>
        <p className="gw-hint">{text.setup.emailHint}</p>
        <label className="gw-check">
          <input type="checkbox" name="weeklyEmail" />
          <span>{text.setup.emailLabel}</span>
        </label>
      </fieldset>

      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {text.setup.submit}
        </button>
      </div>
    </form>
  );
}
