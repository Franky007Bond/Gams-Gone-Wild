"use client";

// The activity-logging flow with file import (REQ-009; FR-3.1, FR-3.5-FR-3.10, FR-3.14).
// The file is read here, in the browser, by the REQ-008 reader. Only its summary values reach
// state; the file, its text, and the parsed document never do, and nothing in this component
// makes a network request with them (SC-005). Failure messages come from fixed text keyed by a
// code, never from file content (SC-007, SC-010).
import { useState, type DragEvent } from "react";
import type { ActivityFormValues, ImportFormState } from "@/domain/activity";
import { readImportFile, summaryToFormValues, type ImportFailure } from "@/import/reader";
import { ActivityForm } from "@/ui/activities/ActivityForm";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";

type Action = (previous: ImportFormState, formData: FormData) => Promise<ImportFormState>;

type Step =
  | { kind: "start"; failure: ImportFailure | null }
  | { kind: "review"; values: ActivityFormValues; missing: string[]; round: number };

const SUMMARY_FIELDS = [
  ["date", "date"],
  ["durationMinutes", "durationMinutes"],
  ["distanceKm", "distanceKm"],
  ["elevationGainM", "elevationGainM"],
] as const;

/** Names of the summary values the file did not give, for the review notice. */
function missingFields(values: ActivityFormValues): string[] {
  return SUMMARY_FIELDS.filter(([key]) => values[key] === undefined).map(([, label]) =>
    text.activity.fields[label].toLowerCase(),
  );
}

function GarminHelp() {
  return (
    <details className="gw-details">
      <summary>{text.import.help.title}</summary>
      <ol>
        {text.import.help.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  );
}

export function ImportFlow({
  manualAction,
  importAction,
  onImportError,
}: {
  manualAction: Action;
  importAction: Action;
  /** Called with no argument when a file cannot be read, so the failure can be counted (FR-13.1). */
  onImportError?: () => Promise<void> | void;
}) {
  const [step, setStep] = useState<Step>({ kind: "start", failure: null });
  const [dragging, setDragging] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    const result = await readImportFile(file);
    if (!result.ok) {
      try {
        void Promise.resolve(onImportError?.()).catch(() => undefined);
      } catch {
        // Counting never blocks the member's next step.
      }
      setStep({ kind: "start", failure: result.reason });
      return;
    }
    const values = summaryToFormValues(result.summary);
    setStep((current) => ({
      kind: "review",
      values,
      missing: missingFields(values),
      round: current.kind === "review" ? current.round + 1 : 0,
    }));
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    void handleFile(event.dataTransfer.files[0]);
  }

  if (step.kind === "review") {
    return (
      <div className="gw-stack">
        <h2>{text.import.reviewTitle}</h2>
        <p>{text.import.reviewIntro}</p>
        {step.missing.length > 0 ? (
          <p className="gw-message">
            {text.import.missing.replace("{fields}", step.missing.join(", "))}
          </p>
        ) : null}
        <ActivityForm
          key={step.round}
          action={importAction}
          prefilled={step.values}
          detailsOpen
          submitLabel={text.activity.actions.save}
          continueLabel={text.activity.actions.logAnother}
        />
        <button
          type="button"
          className="gw-button gw-button--secondary"
          onClick={() => setStep({ kind: "start", failure: null })}
        >
          {text.import.chooseAnother}
        </button>
      </div>
    );
  }

  return (
    <div className="gw-stack">
      <section
        className="gw-card gw-dropzone"
        data-dragging={dragging || undefined}
        aria-labelledby="import-title"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <h2 id="import-title">{text.import.title}</h2>
        <p>{text.import.intro}</p>
        <p className="gw-hint">{text.import.privacy}</p>
        <label className="gw-field">
          {text.import.pick}
          <input
            type="file"
            accept=".gpx,.tcx"
            onChange={(event) => {
              void handleFile(event.target.files?.[0]);
              // So picking the same file again still fires a change.
              event.target.value = "";
            }}
          />
        </label>
        <p className="gw-hint">{text.import.drop}</p>
        <GarminHelp />
      </section>

      {step.failure ? (
        <AstroMoment
          message={text.import.failures[step.failure]}
          situation="error"
          kind="error"
          keepMessage
        />
      ) : null}

      <h2>{text.import.manualTitle}</h2>
      <ActivityForm
        action={manualAction}
        submitLabel={text.activity.actions.save}
        continueLabel={text.activity.actions.logAnother}
      />
    </div>
  );
}
