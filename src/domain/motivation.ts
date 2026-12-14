// Motivation experience (REQ-014; FR-7.1-FR-7.17; SC-008, SC-009, SC-010, SC-016). Pure functions:
// no React, Next.js, or vendor imports (DR-2). Selection takes its randomness as a parameter so it
// is testable. Nothing here remembers what a member saw: the "recently shown" list is supplied by
// the member's own browser for one request and is never stored (FR-7.16).

/** FR-7.2. The keys are what the database stores in motivation_items.mood_tags. */
export const MOOD_KEYS = ["tired", "no_time", "bad_weather", "sore_muscles", "just_lazy"] as const;
export type MoodKey = (typeof MOOD_KEYS)[number];

export function isMoodKey(value: unknown): value is MoodKey {
  return typeof value === "string" && (MOOD_KEYS as readonly string[]).includes(value);
}

export const MOTIVATION_KINDS = ["pep_talk", "quote", "video"] as const;
export type MotivationKind = (typeof MOTIVATION_KINDS)[number];

/** FR-7.14: a member suggests a video or a quote, never a pep talk (matches the row policy). */
export const SUGGESTION_KINDS = ["quote", "video"] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

export function isSuggestionKind(value: unknown): value is SuggestionKind {
  return typeof value === "string" && (SUGGESTION_KINDS as readonly string[]).includes(value);
}

/**
 * How many recently shown items the browser reports and the server avoids repeating (FR-7.6).
 * PROVISIONAL: the specification says "recently shown" without a number.
 */
export const RECENT_ITEMS_LIMIT = 5;

/**
 * Longest text accepted for a suggestion. PROVISIONAL: the specification gives no limits; these
 * only keep one request from carrying unbounded text, like NOTES_MAX_LENGTH for activity notes.
 */
export const SUGGESTION_BODY_MAX_LENGTH = 500;
export const SUGGESTION_ATTRIBUTION_MAX_LENGTH = 100;
export const SUGGESTION_VIDEO_URL_MAX_LENGTH = 200;

/** How many replacements are tried when a picked video cannot be used (FR-7.13). */
export const MAX_SKIPPED_VIDEOS = 3;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isMotivationItemId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Row of public.motivation_items as the server reads it, with only the columns selection needs. */
export interface MotivationRow {
  id: string;
  kind: MotivationKind;
  body: string;
  attribution: string | null;
  video_url: string | null;
  mood_tags: string[];
}

/** The video a member may play after tapping. The embed address is built on the server. */
export interface VideoView {
  embedUrl: string;
}

/** One approved item as the browser receives it (SC-003): no status, author, or approver. */
export interface MotivationItemView {
  id: string;
  kind: MotivationKind;
  body: string;
  attribution: string | null;
  video: VideoView | null;
  favorite: boolean;
}

/** The member's saved items (FR-7.7). Videos appear as titles only until tapped again. */
export interface FavoriteView {
  id: string;
  kind: MotivationKind;
  body: string;
  attribution: string | null;
}

/**
 * What one request for motivation answers (FR-7.4). `astroLine` is null when the catalogue has no
 * line for the moment; the screen then uses its built-in line.
 */
export type MotivationResult =
  | { status: "shown"; item: MotivationItemView; astroLine: string | null }
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "unavailable" };

export interface SuggestionInput {
  kind: SuggestionKind;
  body: string;
  attribution: string | null;
  videoUrl: string | null;
}

export type SuggestionField = "kind" | "body" | "attribution" | "videoUrl";

export type SuggestionParse =
  | { ok: true; value: SuggestionInput }
  | { ok: false; errors: Partial<Record<SuggestionField, string>> };

export type SuggestionFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "invalid"; errors: Partial<Record<SuggestionField, string>> }
  | { status: "unavailable" };

// ---------------------------------------------------------------------------------------------
// External video addresses (SC-009)
// ---------------------------------------------------------------------------------------------

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const WATCH_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com"];
const SHORT_HOST = "youtu.be";

export function isYouTubeVideoId(value: unknown): value is string {
  return typeof value === "string" && YOUTUBE_ID.test(value);
}

/**
 * Reads the video id out of a YouTube watch, share, or embed link, and out of nothing else. Only
 * https links on the YouTube hosts are accepted, with no credentials and no custom port (SC-009).
 * The result is an id, never a URL, so a stored link can only ever lead to the approved
 * privacy-enhanced destination.
 */
export function parseYouTubeVideoId(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  let candidate: string | null = null;
  if (WATCH_HOSTS.includes(host) && url.pathname === "/watch") {
    candidate = url.searchParams.get("v");
  } else if (WATCH_HOSTS.includes(host) && url.pathname.startsWith("/embed/")) {
    candidate = url.pathname.slice("/embed/".length);
  } else if (host === SHORT_HOST) {
    candidate = url.pathname.slice(1);
  }
  return isYouTubeVideoId(candidate) ? candidate : null;
}

/** The canonical link stored for a suggested video. */
export function canonicalVideoUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/** The only embed destination the browser is ever given: YouTube's privacy-enhanced mode. */
export const YOUTUBE_EMBED_ORIGIN = "https://www.youtube-nocookie.com";
const EMBED_PREFIX = `${YOUTUBE_EMBED_ORIGIN}/embed/`;
const EMBED_QUERY = "autoplay=1&rel=0";

/** FR-7.11: the address that starts playing after the member's tap. */
export function youtubeEmbedUrl(videoId: string): string {
  if (!isYouTubeVideoId(videoId)) throw new Error("invalid video id");
  return `${EMBED_PREFIX}${videoId}?${EMBED_QUERY}`;
}

/**
 * True only for an address `youtubeEmbedUrl` could have produced. The player checks it again in
 * the browser before it creates the frame (SC-008, SC-009), so nothing else can ever be embedded.
 */
export function isApprovedEmbedUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith(EMBED_PREFIX)) return false;
  const [id, query, ...rest] = value.slice(EMBED_PREFIX.length).split("?");
  return rest.length === 0 && isYouTubeVideoId(id) && query === EMBED_QUERY;
}

// ---------------------------------------------------------------------------------------------
// Selection (FR-7.4 to FR-7.6)
// ---------------------------------------------------------------------------------------------

/** Trims and de-duplicates the ids a browser reports as recently shown; bad entries are dropped. */
export function parseRecentIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const entry of value) {
    if (isMotivationItemId(entry) && !ids.includes(entry)) ids.push(entry);
    if (ids.length === RECENT_ITEMS_LIMIT) break;
  }
  return ids;
}

function pickFrom<T>(list: readonly T[], random: () => number): T | null {
  if (list.length === 0) return null;
  const index = Math.min(list.length - 1, Math.floor(random() * list.length));
  return list[index] ?? null;
}

/**
 * Picks one approved item at random (FR-7.4).
 *
 * Not repeating a recently shown item comes first: all recent items are avoided, then only the
 * most recent one when that leaves nothing, then none when there is only one item to show. Inside
 * each step an item tagged with the chosen mood is preferred (FR-7.5), and any item is used when
 * none is tagged. `recent` is ordered most recent first. Flagged and skipped items never qualify.
 */
export function pickMotivationItem(input: {
  pool: readonly MotivationRow[];
  mood: MoodKey | null;
  recent: readonly string[];
  unavailable: ReadonlySet<string>;
  random: () => number;
}): MotivationRow | null {
  const { mood } = input;
  const eligible = input.pool.filter((row) => !input.unavailable.has(row.id));
  const steps: ReadonlySet<string>[] = [
    new Set(input.recent),
    new Set(input.recent.slice(0, 1)),
    new Set(),
  ];
  for (const avoided of steps) {
    const fresh = eligible.filter((row) => !avoided.has(row.id));
    const tailored = mood ? fresh.filter((row) => row.mood_tags.includes(mood)) : [];
    const chosen = pickFrom(tailored.length > 0 ? tailored : fresh, input.random);
    if (chosen) return chosen;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Member suggestions (FR-7.14, FR-7.15)
// ---------------------------------------------------------------------------------------------

function field(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Validates a suggested quote or video. A quote needs its attribution (FR-7.10 "attributed
 * quotes"); a video needs a link that reads as a YouTube video (SC-009) and its short description.
 * The value returned stores the canonical link, never the text the member typed.
 */
export function parseSuggestion(raw: {
  kind: unknown;
  body: unknown;
  attribution: unknown;
  videoUrl: unknown;
}): SuggestionParse {
  const errors: Partial<Record<SuggestionField, string>> = {};
  if (!isSuggestionKind(raw.kind)) {
    return { ok: false, errors: { kind: "kind" } };
  }
  const kind = raw.kind;
  const body = field(raw.body);
  const attribution = field(raw.attribution);
  const videoUrl = field(raw.videoUrl);

  if (body === "" || body.length > SUGGESTION_BODY_MAX_LENGTH) errors.body = "body";
  if (attribution.length > SUGGESTION_ATTRIBUTION_MAX_LENGTH) errors.attribution = "attribution";
  if (kind === "quote" && attribution === "") errors.attribution = "attribution";

  let videoId: string | null = null;
  if (kind === "video") {
    videoId =
      videoUrl.length > SUGGESTION_VIDEO_URL_MAX_LENGTH ? null : parseYouTubeVideoId(videoUrl);
    if (!videoId) errors.videoUrl = "videoUrl";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind,
      body,
      attribution: attribution === "" ? null : attribution,
      videoUrl: videoId ? canonicalVideoUrl(videoId) : null,
    },
  };
}
