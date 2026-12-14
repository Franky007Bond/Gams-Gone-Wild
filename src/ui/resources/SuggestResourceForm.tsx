"use client";

// Suggest a resource (FR-8.4, FR-8.5). Presentation only: the server validates every field and
// stores the suggestion as pending. Nothing here can approve content (SC-016).
import { useActionState } from "react";
import type { ResourceFormState } from "@/domain/resources";
import { text } from "@/ui/text";
import { ResourceFields } from "./ResourceFields";

type Action = (previous: ResourceFormState, formData: FormData) => Promise<ResourceFormState>;

const idle: ResourceFormState = { status: "idle" };

export function SuggestResourceForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, idle);
  const t = text.resources.suggest;
  const errors = state.status === "invalid" ? state.errors : {};

  return (
    <form action={submit} className="gw-card gw-stack" aria-labelledby="suggest-resource-heading">
      <h2 id="suggest-resource-heading">{t.title}</h2>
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

      <ResourceFields
        idPrefix="suggest-resource"
        errors={errors}
        errorText={{ ...t.errors, description: "" }}
        labels={{ category: t.category, title: t.name, url: t.url, extra: t.note }}
        extra="note"
        chooseCategory={t.chooseCategory}
        urlHint={t.urlHint}
      />

      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
          {t.submit}
        </button>
      </div>
    </form>
  );
}
