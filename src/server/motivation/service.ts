// Application rules for the motivation experience (REQ-014; FR-7.1-FR-7.16; SC-001, SC-002,
// SC-003, SC-006, SC-008, SC-009, SC-016). Depends only on the ports below, never on Supabase or
// Next.js types (DR-2, DR-5). The member id always comes from the verified session; the browser
// supplies only a mood, the ids it showed recently, an item id, and suggestion fields.
//
// Nothing here records what a member saw. The recently shown ids arrive with the request, are used
// to pick, and are dropped (FR-7.16). The only trace of use is an aggregate counter.
import type { AnalyticsEventName } from "@/domain/analytics-events";
import {
  MAX_SKIPPED_VIDEOS,
  isMoodKey,
  isMotivationItemId,
  parseRecentIds,
  parseSuggestion,
  parseYouTubeVideoId,
  pickMotivationItem,
  type FavoriteView,
  type MotivationItemView,
  type MotivationResult,
  type MotivationRow,
  type SuggestionFormState,
  type SuggestionInput,
} from "@/domain/motivation";
import type { VideoAdapter } from "@/server/adapters";
import type { SessionUser } from "@/server/access/service";

export type FlagSource = "member_report" | "system_detected";

/**
 * Persistence for motivation. Item reads are of approved items only; the Supabase adapter runs
 * under the member's own session, so row-level policies enforce the same rules independently
 * (SC-001, SC-016). Flags written by the system and the list of flagged ids need the service role
 * and stay inside the adapter (SC-004): a flagged id never carries who flagged it.
 */
export interface MotivationStore {
  listApproved(): Promise<MotivationRow[]>;
  getApproved(id: string): Promise<MotivationRow | null>;
  /** Ids of items with an open flag. Ids only. */
  listFlaggedItemIds(): Promise<string[]>;
  listFavoriteIds(userId: string): Promise<string[]>;
  listFavorites(userId: string): Promise<MotivationRow[]>;
  /** Saves the member's favorite; says whether it is new. Saving twice is not an error. */
  addFavorite(userId: string, itemId: string): Promise<{ created: boolean }>;
  removeFavorite(userId: string, itemId: string): Promise<void>;
  /** Raises one open flag for the item; does nothing when one is already open. */
  flagItem(itemId: string, source: FlagSource, reportedBy: string | null): Promise<void>;
  /** Stores a pending suggestion for the member. It can never be stored as approved. */
  createSuggestion(userId: string, suggestion: SuggestionInput): Promise<void>;
  /** Active Astro lines for the motivation moment (FR-12.1). */
  listAstroLines(): Promise<string[]>;
}

export interface MotivationDeps {
  store: MotivationStore;
  video: VideoAdapter;
  /** Counts one allowlisted aggregate event; never throws (SC-006). */
  countEvent: (name: AnalyticsEventName) => Promise<boolean>;
  random: () => number;
}

function toView(
  deps: MotivationDeps,
  row: MotivationRow,
  videoId: string | null,
  favorite: boolean,
): MotivationItemView {
  return {
    id: row.id,
    kind: row.kind,
    body: row.body,
    attribution: row.attribution,
    video: videoId ? { embedUrl: deps.video.embedUrl(videoId) } : null,
    favorite,
  };
}

/** FR-7.13: an unusable video is skipped for this request and flagged; a flag failure is not fatal. */
async function skipVideo(deps: MotivationDeps, row: MotivationRow): Promise<void> {
  try {
    await deps.store.flagItem(row.id, "system_detected", null);
  } catch {
    // The video is still skipped; the next request tries to flag it again.
  }
}

async function astroLine(deps: MotivationDeps): Promise<string | null> {
  try {
    const lines = await deps.store.listAstroLines();
    if (lines.length === 0) return null;
    const index = Math.min(lines.length - 1, Math.floor(deps.random() * lines.length));
    return lines[index] ?? null;
  } catch {
    return null;
  }
}

/**
 * FR-7.4 to FR-7.6, FR-7.13: one random approved item for the member, tailored to the mood when
 * there is one, not repeating what the browser reports as recently shown, skipping videos that are
 * flagged, malformed, or gone. `mood` may be absent: the picker is skippable (FR-7.3).
 */
export async function requestMotivation(
  deps: MotivationDeps,
  member: SessionUser,
  input: { mood?: unknown; recent?: unknown },
): Promise<MotivationResult> {
  const moodInput = input.mood ?? null;
  if (moodInput !== null && !isMoodKey(moodInput)) return { status: "invalid" };
  const mood = moodInput;
  const recent = parseRecentIds(input.recent);

  try {
    const [pool, flagged, favorites] = await Promise.all([
      deps.store.listApproved(),
      deps.store.listFlaggedItemIds(),
      deps.store.listFavoriteIds(member.id),
    ]);
    const unavailable = new Set(flagged);

    for (let attempt = 0; attempt <= MAX_SKIPPED_VIDEOS; attempt++) {
      const row = pickMotivationItem({ pool, mood, recent, unavailable, random: deps.random });
      if (!row) return { status: "empty" };

      let videoId: string | null = null;
      if (row.kind === "video") {
        videoId = parseYouTubeVideoId(row.video_url);
        if (!videoId || !(await deps.video.isAvailable(videoId))) {
          unavailable.add(row.id);
          await skipVideo(deps, row);
          continue;
        }
      }

      await deps.countEvent("motivation_used");
      if (mood) await deps.countEvent("mood_picker_used");
      return {
        status: "shown",
        item: toView(deps, row, videoId, favorites.includes(row.id)),
        astroLine: await astroLine(deps),
      };
    }
    return { status: "empty" };
  } catch {
    return { status: "unavailable" };
  }
}

export type FavoriteResult =
  | { status: "saved"; created: boolean }
  | { status: "removed" }
  | { status: "not_found" }
  | { status: "invalid" }
  | { status: "unavailable" };

/**
 * FR-7.7: save an approved item for the member, or take it back. Only the member's own favorites
 * are touched, and only an approved item can be saved. A first save counts one `favorite_saved`.
 */
export async function setFavorite(
  deps: MotivationDeps,
  member: SessionUser,
  itemId: unknown,
  saved: boolean,
): Promise<FavoriteResult> {
  if (!isMotivationItemId(itemId)) return { status: "invalid" };
  try {
    if (!saved) {
      await deps.store.removeFavorite(member.id, itemId);
      return { status: "removed" };
    }
    if (!(await deps.store.getApproved(itemId))) return { status: "not_found" };
    const { created } = await deps.store.addFavorite(member.id, itemId);
    if (created) await deps.countEvent("favorite_saved");
    return { status: "saved", created };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-7.7: the member's saved items, for the profile. Throws when persistence is unavailable. */
export async function readFavorites(
  deps: MotivationDeps,
  member: SessionUser,
): Promise<FavoriteView[]> {
  const rows = await deps.store.listFavorites(member.id);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    body: row.body,
    attribution: row.attribution,
  }));
}

export type ReportResult =
  | { status: "reported" }
  | { status: "not_found" }
  | { status: "invalid" }
  | { status: "unavailable" };

/** A member says an approved video will not play: it is flagged for Organizers (FR-7.13). */
export async function reportVideo(
  deps: MotivationDeps,
  member: SessionUser,
  itemId: unknown,
): Promise<ReportResult> {
  if (!isMotivationItemId(itemId)) return { status: "invalid" };
  try {
    const row = await deps.store.getApproved(itemId);
    if (!row || row.kind !== "video") return { status: "not_found" };
    await deps.store.flagItem(itemId, "member_report", member.id);
    return { status: "reported" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-7.14, FR-7.15, SC-016: a suggested video or quote is stored as pending, attributed to the
 * suggester, and stays out of live content until an Organizer approves it elsewhere. Nothing in
 * this module can approve, edit, or remove content.
 */
export async function submitSuggestion(
  deps: MotivationDeps,
  member: SessionUser,
  raw: { kind: unknown; body: unknown; attribution: unknown; videoUrl: unknown },
): Promise<SuggestionFormState> {
  const parsed = parseSuggestion(raw);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    await deps.store.createSuggestion(member.id, parsed.value);
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}
