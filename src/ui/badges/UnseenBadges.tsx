"use client";

// Shows the badge celebration for badges earned outside the activity save screen (a cheer, a saved
// favorite, an approved suggestion), the next time the member opens the app. The server decided
// which badges are new; this marks them as seen as soon as they are shown, so they celebrate once.
import { useEffect, useRef, useState } from "react";
import type { NewBadge } from "@/domain/activity";
import { BadgeCelebration } from "@/ui/badges/BadgeCelebration";
import { text } from "@/ui/text";

export function UnseenBadges({
  badges,
  markSeen,
}: {
  badges: readonly NewBadge[];
  markSeen: (keys: string[]) => Promise<void>;
}) {
  const signature = badges.map((badge) => badge.key).join(",");
  const [dismissed, setDismissed] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const visible = signature !== "" && signature !== dismissed;

  useEffect(() => {
    if (!visible) return;
    void markSeen(signature.split(","));
    button.current?.focus();
  }, [visible, signature, markSeen]);

  if (!visible) return null;
  return (
    <div className="gw-celebration-overlay">
      <div className="gw-celebration-dialog">
        <BadgeCelebration badges={badges} />
        <div className="gw-actions">
          <button
            ref={button}
            type="button"
            className="gw-button gw-button--primary"
            onClick={() => setDismissed(signature)}
          >
            {text.badges.celebrationDismiss}
          </button>
        </div>
      </div>
    </div>
  );
}
