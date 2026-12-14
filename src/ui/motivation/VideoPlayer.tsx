"use client";

// Motivation video (FR-7.11, FR-7.12, FR-7.13; SC-008, SC-009). Nothing from YouTube is requested
// until the member taps play: before the tap this renders only a button and a one-line notice, no
// frame, no thumbnail, no script. After the tap it creates one frame pointing at the privacy-
// enhanced address the server built. The address is checked again here, so a value that is not
// exactly that address never becomes a frame. The title is plain text (SC-010).
import { useState } from "react";
import { isApprovedEmbedUrl } from "@/domain/motivation";
import { text } from "@/ui/text";

type ReportState = "idle" | "sending" | "reported" | "failed";

export function VideoPlayer({
  embedUrl,
  showNotice,
  onPlay,
  onReport,
}: {
  embedUrl: string;
  /** The notice shows until the member has played a video once. */
  showNotice: boolean;
  onPlay: () => void;
  /** Flags the video for Organizers; resolves to whether it was passed on. */
  onReport: () => Promise<boolean>;
}) {
  const [playing, setPlaying] = useState(false);
  const [report, setReport] = useState<ReportState>("idle");
  const t = text.motivation.video;

  if (!isApprovedEmbedUrl(embedUrl)) return null;

  async function sendReport() {
    setReport("sending");
    setReport((await onReport()) ? "reported" : "failed");
  }

  if (!playing) {
    return (
      <div className="gw-stack" data-video-state="idle">
        {showNotice ? <p className="gw-hint">{t.notice}</p> : null}
        <div className="gw-actions">
          <button
            type="button"
            className="gw-button gw-button--primary"
            onClick={() => {
              setPlaying(true);
              onPlay();
            }}
          >
            {t.play}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="gw-stack" data-video-state="playing">
      <iframe
        className="gw-video-frame"
        src={embedUrl}
        title={t.frameTitle}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
      />
      {report === "reported" ? (
        <p className="gw-message" role="status">
          {t.reported}
        </p>
      ) : (
        <div className="gw-actions">
          <button
            type="button"
            className="gw-button gw-button--tertiary"
            disabled={report === "sending"}
            onClick={sendReport}
          >
            {t.report}
          </button>
        </div>
      )}
      {report === "failed" ? (
        <p className="gw-message" role="alert">
          {t.reportFailed}
        </p>
      ) : null}
    </div>
  );
}
