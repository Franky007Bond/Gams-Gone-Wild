// Application commands for motivation (OD-003). Called by Server Components and Server Actions.
// Each one verifies the member first (SC-001), reads only the fields it names (SC-002), and
// returns view models, never rows (SC-003). Content is only read and suggested here: approving,
// editing, or removing it belongs to Organizers (SC-016).
import { cookies } from "next/headers";
import type { FavoriteView, MotivationResult, SuggestionFormState } from "@/domain/motivation";
import { requireMember } from "@/server/access/commands";
import { createMotivationStore } from "@/server/adapters/supabase-motivation";
import { createVideoAdapter } from "@/server/adapters/youtube";
import { recordEvent } from "@/server/analytics/events";
import { recheckBadges } from "@/server/badges/commands";
import {
  readFavorites,
  reportVideo,
  requestMotivation,
  setFavorite,
  submitSuggestion,
  type FavoriteResult,
  type MotivationDeps,
  type ReportResult,
} from "./service";

async function deps(): Promise<MotivationDeps> {
  const store = await cookies();
  return {
    store: createMotivationStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    video: createVideoAdapter(),
    countEvent: (name) => recordEvent(name),
    random: Math.random,
  };
}

/**
 * The motivation page's request for one item (FR-7.1-FR-7.6). `mood` is absent when the picker was
 * skipped. `recent` is the list of ids this browser showed lately; it is used for this request
 * only and never stored (FR-7.16).
 */
export async function requestOwnMotivation(input: {
  mood?: unknown;
  recent?: unknown;
}): Promise<MotivationResult> {
  const member = await requireMember();
  try {
    return await requestMotivation(await deps(), member, input);
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * The heart button (FR-7.7). A first save may complete the First Favorite badge criterion, so
 * badges are rechecked; that step never throws (FR-5.11).
 */
export async function submitFavorite(itemId: string, saved: boolean): Promise<FavoriteResult> {
  const member = await requireMember();
  try {
    const result = await setFavorite(await deps(), member, itemId, saved);
    if (result.status === "saved" && result.created) await recheckBadges(member.id);
    return result;
  } catch {
    return { status: "unavailable" };
  }
}

/** The member's saved items, for the profile (FR-7.7). Throws when persistence is unavailable. */
export async function readOwnFavorites(): Promise<FavoriteView[]> {
  const member = await requireMember();
  return readFavorites(await deps(), member);
}

/** "This video won't play": flags the video for Organizers (FR-7.13). */
export async function submitVideoReport(itemId: string): Promise<ReportResult> {
  const member = await requireMember();
  try {
    return await reportVideo(await deps(), member, itemId);
  } catch {
    return { status: "unavailable" };
  }
}

/** The suggestion form (FR-7.14). Reads only `kind`, `body`, `attribution`, and `videoUrl`. */
export async function submitOwnSuggestion(formData: FormData): Promise<SuggestionFormState> {
  const member = await requireMember();
  try {
    return await submitSuggestion(await deps(), member, {
      kind: formData.get("kind"),
      body: formData.get("body"),
      attribution: formData.get("attribution"),
      videoUrl: formData.get("videoUrl"),
    });
  } catch {
    return { status: "unavailable" };
  }
}
