// Application commands for activities (OD-003). Called by Server Actions and Server Components.
// Each one verifies the member first (SC-001), reads only the fields it names from the form
// (SC-002), and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type {
  ActivityFormState,
  ActivityFormValues,
  DeleteFormState,
  ImportFormState,
} from "@/domain/activity";
import type { OwnActivityView } from "@/domain/views";
import { requireMember } from "@/server/access/commands";
import { createActivityStore } from "@/server/adapters/supabase-activities";
import { recordEvent } from "@/server/analytics/events";
import { badgeEffects } from "@/server/badges/commands";
import { challengeEffects } from "@/server/challenges/commands";
import { goalEffects } from "@/server/goals/commands";
import {
  combineEffects,
  createActivity,
  createImportedActivity,
  deleteActivity,
  getOwnActivity,
  listOwnActivities,
  updateActivity,
  type ActivityDeps,
  type SaveResult,
} from "./service";

async function deps(): Promise<ActivityDeps> {
  const store = await cookies();
  return {
    store: createActivityStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    // Order matters: the challenge step records a reached target before the badge step reads it.
    effects: combineEffects(await challengeEffects(), await goalEffects(), await badgeEffects()),
    now: () => new Date(),
  };
}

/** The editable fields, by name. Anything else in the form (ids, owner, source) is ignored. */
function draftFields(formData: FormData) {
  return {
    date: formData.get("date"),
    type: formData.get("type"),
    durationMinutes: formData.get("durationMinutes"),
    distanceKm: formData.get("distanceKm"),
    elevationGainM: formData.get("elevationGainM"),
    effort: formData.get("effort"),
    notes: formData.get("notes"),
    onlyTotals: formData.get("onlyTotals"),
  };
}

/** The typed text, for handing back when a save fails. Non-text entries (files) are dropped. */
function typedValues(formData: FormData): ActivityFormValues {
  const values: ActivityFormValues = {};
  for (const key of [
    "date",
    "type",
    "durationMinutes",
    "distanceKm",
    "elevationGainM",
    "effort",
    "notes",
    "onlyTotals",
  ] as const) {
    const value = formData.get(key);
    if (typeof value === "string") values[key] = value;
  }
  return values;
}

function toFormState(result: SaveResult, formData: FormData): ActivityFormState {
  switch (result.status) {
    case "saved":
    case "not_found":
      return result;
    case "invalid":
      return { status: "invalid", errors: result.errors, values: typedValues(formData) };
    case "unavailable":
      return { status: "unavailable", values: typedValues(formData) };
  }
}

/** Log activity form (FR-2.2-FR-2.9, FR-2.17). */
export async function submitNewActivity(formData: FormData): Promise<ActivityFormState> {
  const member = await requireMember();
  try {
    const result = await createActivity(await deps(), member, draftFields(formData));
    // FR-13.1: counted after the save, by name only (SC-006); a failed count changes nothing.
    if (result.status === "saved") await recordEvent("activity_saved_manual");
    return toFormState(result, formData);
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}

/**
 * Import review form (FR-3.5, FR-3.6, FR-3.10, FR-3.11). Reads only the named summary fields,
 * effort, and notes; no file data can arrive here because the browser reader keeps none of it
 * (SC-005). `confirmDuplicate` is the member's "save anyway" after seeing the warning.
 */
export async function submitImportedActivity(formData: FormData): Promise<ImportFormState> {
  const member = await requireMember();
  try {
    const result = await createImportedActivity(
      await deps(),
      member,
      draftFields(formData),
      formData.get("confirmDuplicate") === "yes",
    );
    if (result.status === "possible_duplicate") {
      return { status: "possible_duplicate", values: typedValues(formData) };
    }
    if (result.status === "saved") await recordEvent("activity_saved_import");
    return toFormState(result, formData);
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}

/** Edit form for one of the member's own activities (FR-2.10, FR-2.15, FR-2.18). */
export async function submitActivityEdit(
  id: string,
  formData: FormData,
): Promise<ActivityFormState> {
  const member = await requireMember();
  try {
    return toFormState(
      await updateActivity(await deps(), member, id, draftFields(formData)),
      formData,
    );
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}

/** Delete one of the member's own activities after confirmation (FR-2.11, FR-2.12). */
export async function submitActivityDelete(
  id: string,
  formData: FormData,
): Promise<DeleteFormState> {
  const member = await requireMember();
  try {
    return await deleteActivity(await deps(), member, {
      id,
      confirmed: formData.get("confirmed") === "yes",
    });
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * For the activity pages: one own activity, or null (missing, or someone else's). Throws when
 * persistence is unavailable, so the error screen shows instead of a false "not found".
 */
export async function readOwnActivity(id: string): Promise<OwnActivityView | null> {
  const member = await requireMember();
  return getOwnActivity(await deps(), member, id);
}

/** For the activity list page. Throws when persistence is unavailable. */
export async function readOwnActivities(): Promise<OwnActivityView[]> {
  const member = await requireMember();
  return listOwnActivities(await deps(), member);
}
