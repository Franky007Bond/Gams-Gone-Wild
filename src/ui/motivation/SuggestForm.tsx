"use client";

// Suggest a video or quote (FR-7.14, FR-7.15). Presentation only: the server validates every field
// and stores the suggestion as pending. Nothing here can approve content (SC-016). The member's
// text is echoed back only as the value of a field, never as markup (SC-010).
import { useActionState } from "react";
import type { SuggestionFormState } from "@/domain/motivation";
import { text } from "@/ui/text";

type Action = (previous: SuggestionFormState, formData: FormData) => Promise<SuggestionFormState>;

const idle: SuggestionFormState = { status: "idle" };

export function SuggestForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const t = text.motivation.suggest;
  const errors = state.status === "invalid" ? state.errors : {};

  return (
    <form
      // A saved suggestion clears the form: React resets uncontrolled fields after the action.
      action={submit}
      className="gw-card gw-stack"
      aria-labelledby="suggest-title"
    >
      <h2 id="suggest-title">{t.title}</h2>
      <p className="gw-hint">{t.explain}</p>
      {state.status === "saved" ? (
        <p className="gw-message" role="status">
          {t.saved}
        </p>
      ) : null}
      {state.status === "invalid" ? (
        <p className="gw-message" role="alert">
          {t.errors.form}
        </p>
      ) : null}
      {state.status === "unavailable" ? (
        <p className="gw-message" role="alert">
          {t.unavailable}
        </p>
      ) : null}

      <fieldset className="gw-fieldset">
        <legend>{t.kind}</legend>
        <label className="gw-check">
          <input type="radio" name="kind" value="quote" defaultChecked />
          <span>{t.quote}</span>
        </label>
        <label className="gw-check">
          <input type="radio" name="kind" value="video" />
          <span>{t.video}</span>
        </label>
        {errors.kind ? (
          <p className="gw-field-error" role="alert">
            {t.errors.kind}
          </p>
        ) : null}
      </fieldset>

      <div className="gw-field">
        <label htmlFor="suggest-body">{t.body}</label>
        <textarea
          id="suggest-body"
          name="body"
          rows={3}
          required
          maxLength={500}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? "suggest-body-error" : undefined}
        />
        {errors.body ? (
          <p id="suggest-body-error" className="gw-field-error">
            {t.errors.body}
          </p>
        ) : null}
      </div>

      <div className="gw-field">
        <label htmlFor="suggest-attribution">{t.attribution}</label>
        <input
          id="suggest-attribution"
          name="attribution"
          type="text"
          maxLength={100}
          aria-invalid={errors.attribution ? true : undefined}
          aria-describedby={errors.attribution ? "suggest-attribution-error" : undefined}
        />
        {errors.attribution ? (
          <p id="suggest-attribution-error" className="gw-field-error">
            {t.errors.attribution}
          </p>
        ) : null}
      </div>

      <div className="gw-field">
        <label htmlFor="suggest-video">{t.videoUrl}</label>
        <input
          id="suggest-video"
          name="videoUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          maxLength={200}
          aria-invalid={errors.videoUrl ? true : undefined}
          aria-describedby={errors.videoUrl ? "suggest-video-error" : "suggest-video-hint"}
        />
        <p id="suggest-video-hint" className="gw-hint">
          {t.videoHint}
        </p>
        {errors.videoUrl ? (
          <p id="suggest-video-error" className="gw-field-error">
            {t.errors.videoUrl}
          </p>
        ) : null}
      </div>

      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {t.submit}
        </button>
      </div>
    </form>
  );
}
