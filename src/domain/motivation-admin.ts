// Organizer review of suggested videos and quotes, and of videos members reported (REQ-016;
// FR-10.1 to FR-10.3; SC-009, SC-010, SC-016). Pure functions: no React, Next.js, or vendor
// imports (DR-2). The service edits with `parseSuggestion` of REQ-014, so an Organizer cannot
// store a video link or a quote that a member could not have suggested.
import {
  canonicalVideoUrl,
  parseYouTubeVideoId,
  type SuggestionField,
  type SuggestionKind,
} from "./motivation";

export type MotivationReviewStatus = "pending" | "approved";

/** Row of public.motivation_items as the Organizer queue reads it. Never reaches a browser. */
export interface MotivationAdminRow {
  id: string;
  kind: SuggestionKind;
  body: string;
  attribution: string | null;
  video_url: string | null;
  status: MotivationReviewStatus;
}

/** One entry of the Organizer queue (SC-003): no author, approver, or member id. */
export interface MotivationAdminView {
  id: string;
  kind: SuggestionKind;
  status: MotivationReviewStatus;
  body: string;
  attribution: string | null;
  /** The address of the video, rebuilt from its id. Null for a quote or an unusable address. */
  href: string | null;
  /** The stored video address, for the edit field. */
  videoUrl: string;
  flagged: boolean;
}

export interface MotivationAdminOverview {
  pending: MotivationAdminView[];
  flagged: MotivationAdminView[];
}

export type MotivationAdminFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "invalid"; errors: Partial<Record<SuggestionField, string>> }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "unavailable" };

/**
 * The link an Organizer follows to look at a video. It is rebuilt from the video id found in the
 * stored address, so only a YouTube watch link can ever be produced (SC-009).
 */
export function organizerVideoHref(videoUrl: string | null): string | null {
  const id = parseYouTubeVideoId(videoUrl);
  return id ? canonicalVideoUrl(id) : null;
}

export function toMotivationAdminView(
  row: MotivationAdminRow,
  flagged: boolean,
): MotivationAdminView {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    body: row.body,
    attribution: row.attribution,
    href: row.kind === "video" ? organizerVideoHref(row.video_url) : null,
    videoUrl: row.video_url ?? "",
    flagged,
  };
}
