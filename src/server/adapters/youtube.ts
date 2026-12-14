// YouTube adapter (DR-5; SC-008, SC-009). Server-only. It is the one place that knows YouTube's
// addresses. Two things come out of it: the privacy-enhanced embed address the browser may load
// after a tap, and an availability check the server runs itself.
//
// The availability check is a server-side fetch, so its target is fixed: the host and path below
// never come from stored or member-supplied text, and only a validated 11-character video id is
// put in the query (SC-009). The request carries no member identity.
import { YOUTUBE_EMBED_ORIGIN, isYouTubeVideoId, youtubeEmbedUrl } from "@/domain/motivation";
import type { VideoAdapter } from "./index";

/** The only embed destination the browser is ever given (FR-7.11). */
export const EMBED_ORIGIN = YOUTUBE_EMBED_ORIGIN;
const OEMBED_ENDPOINT = "https://www.youtube.com/oembed";

/** How long the availability check may take before the server assumes the video is fine. */
export const AVAILABILITY_TIMEOUT_MS = 3000;

/** Statuses that mean the video is gone, private, or not embeddable. Anything else is not proof. */
const GONE_STATUSES = [400, 401, 403, 404];

export type FetchLike = (
  input: string,
  init: { signal: AbortSignal; redirect: "error"; cache: "no-store" },
) => Promise<{ status: number }>;

/** FR-7.11: privacy-enhanced mode, started by the member's tap. */
export const embedUrl = youtubeEmbedUrl;

/**
 * FR-7.13: is the video still there? A clear "gone" answer from YouTube says no. A timeout, a
 * network failure, or an unexpected status says yes: a hiccup must not hide good content or flag
 * it for Organizers.
 */
export async function isVideoAvailable(
  videoId: string,
  fetcher: FetchLike = fetch as unknown as FetchLike,
): Promise<boolean> {
  if (!isYouTubeVideoId(videoId)) return false;
  const watch = `https://www.youtube.com/watch?v=${videoId}`;
  const target = `${OEMBED_ENDPOINT}?format=json&url=${encodeURIComponent(watch)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AVAILABILITY_TIMEOUT_MS);
  try {
    const response = await fetcher(target, {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    });
    return !GONE_STATUSES.includes(response.status);
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

export function createVideoAdapter(fetcher?: FetchLike): VideoAdapter {
  return {
    kind: "video",
    embedUrl,
    isAvailable: (videoId) => isVideoAvailable(videoId, fetcher),
  };
}
