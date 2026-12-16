"use client";

// Export and account deletion in Settings (REQ-018; FR-11.1-FR-11.3). Presentation only: both
// actions act on the signed-in member on the server and take no identifier from this page (SC-013).
// The export file is built in the browser from the JSON the server returns, and is never put in a
// URL.
import { useActionState, useState, useTransition } from "react";
import type { DeleteAccountFormState, ExportFormState } from "@/domain/account";
import { text } from "@/ui/text";

type ExportAction = () => Promise<ExportFormState>;
type DeleteAction = (
  previous: DeleteAccountFormState,
  formData: FormData,
) => Promise<DeleteAccountFormState>;

const idle: DeleteAccountFormState = { status: "idle" };

function download(filename: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function AccountPanel({
  exportAction,
  deleteAction,
}: {
  exportAction: ExportAction;
  deleteAction: DeleteAction;
}) {
  const t = text.account;
  const [exported, setExported] = useState<ExportFormState>({ status: "idle" });
  const [exporting, startExport] = useTransition();
  const [state, submit, pending] = useActionState(deleteAction, idle);
  const [asking, setAsking] = useState(false);

  if (state.status === "deleted") {
    return (
      <section className="gw-card gw-stack" aria-labelledby="account-deleted">
        <h2 id="account-deleted">{t.deleted}</h2>
        {/* A plain link, so the browser drops everything it kept for the deleted member. */}
        <a href="/sign-in" className="gw-button gw-button--primary">
          {t.deletedLink}
        </a>
      </section>
    );
  }

  const failure =
    state.status === "organizer_blocked"
      ? t.organizerBlocked
      : state.status === "unavailable" || state.status === "confirmation_required"
        ? t.failed
        : null;

  return (
    <section className="gw-card gw-stack" aria-labelledby="account-title">
      <h2 id="account-title">{t.title}</h2>

      <div className="gw-stack">
        <h3>{t.exportTitle}</h3>
        <p>{t.exportExplain}</p>
        <div className="gw-actions">
          <button
            type="button"
            className="gw-button gw-button--secondary"
            disabled={exporting}
            onClick={() =>
              startExport(async () => {
                const result = await exportAction();
                if (result.status === "ready") download(result.filename, result.json);
                // The file itself is not kept in state: only whether it worked.
                setExported(
                  result.status === "ready" ? { status: "ready", filename: "", json: "" } : result,
                );
              })
            }
          >
            {t.exportAction}
          </button>
        </div>
        {exported.status === "ready" ? (
          <p className="gw-message" role="status">
            {t.exportDone}
          </p>
        ) : null}
        {exported.status === "unavailable" ? (
          <p className="gw-message" role="alert">
            {t.exportFailed}
          </p>
        ) : null}
      </div>

      <div className="gw-stack">
        <h3>{t.deleteTitle}</h3>
        <p>{t.deleteExplain}</p>
        {!asking ? (
          <div className="gw-actions">
            <button
              type="button"
              className="gw-button gw-button--tertiary"
              onClick={() => setAsking(true)}
            >
              {t.deleteAction}
            </button>
          </div>
        ) : (
          <form
            action={submit}
            role="alertdialog"
            aria-labelledby="delete-account-title"
            className="gw-card"
          >
            <h3 id="delete-account-title">{t.deleteQuestion}</h3>
            <input type="hidden" name="confirmed" value="yes" />
            <div className="gw-actions">
              <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
                {t.deleteConfirm}
              </button>
              <button
                type="button"
                className="gw-button gw-button--secondary"
                onClick={() => setAsking(false)}
              >
                {t.deleteKeep}
              </button>
            </div>
          </form>
        )}
        {failure ? (
          <p className="gw-message" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </section>
  );
}
