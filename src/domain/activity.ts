// Activity input rules (REQ-007; FR-2.2-FR-2.9, FR-2.16; SC-002). Pure functions: every field is
// untrusted and is validated here before any persistence call. Identity, ownership, and the
// imported marker are never part of the input; the server supplies them.
import { isActivityType, type ActivityType } from "./activity-types";
import type { GoalReaction } from "./goals";
import type { OwnActivityView } from "./views";

// Bounds the specification states: duration is a positive whole number of minutes, distance and
// ascent are not negative, effort is 1-10 (FR-2.2, FR-2.5, FR-2.6, FR-2.8; schema checks).
export const EFFORT_MIN = 1;
export const EFFORT_MAX = 10;

// Upper bounds the specification leaves silent. They only stop values that no real session can
// have (and that would break totals or overflow a column), and are PROVISIONAL until the owner
// decides the real limits. Kept in one place so the decision is a one-line change.
export const NOTES_MAX_LENGTH = 500;
export const DURATION_MAX_MINUTES = 10_080;
export const DISTANCE_MAX_KM = 9_999.9;
export const ELEVATION_MAX_M = 50_000;

/** What a member may set on an activity. No id, owner, source, or timestamps (SC-002). */
export interface ActivityDraft {
  date: string;
  type: ActivityType;
  durationMinutes: number;
  distanceKm: number | null;
  elevationGainM: number | null;
  /** Null when no effort was entered; training load then uses 5, marked estimated (FR-2.16). */
  effort: number | null;
  notes: string | null;
  onlyTotals: boolean;
}

export type ActivityField =
  "date" | "type" | "durationMinutes" | "distanceKm" | "elevationGainM" | "effort" | "notes";

export type ActivityFieldError =
  "required" | "invalid" | "out_of_range" | "too_long" | "future_date";

export type ActivityFieldErrors = Partial<Record<ActivityField, ActivityFieldError>>;

export type ParsedActivity =
  { ok: true; value: ActivityDraft } | { ok: false; errors: ActivityFieldErrors };

/** A badge earned by one save (REQ-012). `group` marks a badge the whole group earned. */
export interface NewBadge {
  key: string;
  name: string;
  group?: boolean;
}

/**
 * The text the member typed, handed back so a failed save does not wipe the form. It is the
 * member's own input going back to the same member, as text only.
 */
export type ActivityFormValues = Partial<Record<ActivityField | "onlyTotals", string>>;

/** What the activity form shows after a command. Carries no raw rows (SC-003). */
export type ActivityFormState =
  | { status: "idle" }
  | {
      status: "saved";
      activity: OwnActivityView;
      newBadges: NewBadge[];
      goalReactions: GoalReaction[];
    }
  | { status: "invalid"; errors: ActivityFieldErrors; values: ActivityFormValues }
  | { status: "unavailable"; values: ActivityFormValues }
  | { status: "not_found" };

/**
 * What the import review form shows after saving (REQ-009). A possible duplicate is a warning,
 * not an error (FR-3.10): the values come back so the member can save anyway or change them.
 */
export type ImportFormState =
  ActivityFormState | { status: "possible_duplicate"; values: ActivityFormValues };

export type DeleteFormState =
  | { status: "idle" }
  | { status: "deleted" }
  | { status: "confirmation_required" }
  | { status: "not_found" }
  | { status: "unavailable" };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WHOLE_NUMBER = /^\d{1,9}$/;
const DECIMAL_NUMBER = /^\d{1,6}(?:[.,]\d{1,6})?$/;
// Tab, line feed, and carriage return are fine in notes; other control characters are not.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const MS_PER_DAY = 86_400_000;

function isBlank(value: unknown): boolean {
  return (
    value === undefined || value === null || (typeof value === "string" && value.trim() === "")
  );
}

function asText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.trim() : null;
}

/** True when the text is a real calendar date in YYYY-MM-DD form. */
export function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** The UTC calendar date of an instant, as YYYY-MM-DD. */
export function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

function parseDate(value: unknown, today: string): { date?: string; error?: ActivityFieldError } {
  if (isBlank(value)) return { error: "required" };
  const text = asText(value);
  if (text === null || !isCalendarDate(text)) return { error: "invalid" };
  // The member's local "today" can be a day ahead of UTC, so one day of slack is allowed. A date
  // further ahead is not a past or present session (FR-2.3). PROVISIONAL: the specification does
  // not say whether future dates are allowed.
  if (text > addDays(today, 1)) return { error: "future_date" };
  return { date: text };
}

function parseWholeNumber(
  value: unknown,
  min: number,
  max: number,
): { number?: number; error?: ActivityFieldError } {
  const text = asText(value);
  if (text === null || !WHOLE_NUMBER.test(text)) return { error: "invalid" };
  const number = Number(text);
  return number < min || number > max ? { error: "out_of_range" } : { number };
}

function parseDistance(value: unknown): { number?: number; error?: ActivityFieldError } {
  const text = asText(value);
  if (text === null || !DECIMAL_NUMBER.test(text)) return { error: "invalid" };
  // One decimal place (FR-2.5): extra digits are rounded rather than refused.
  const number = Math.round(Number(text.replace(",", ".")) * 10) / 10;
  return number > DISTANCE_MAX_KM ? { error: "out_of_range" } : { number };
}

function parseOnlyTotals(value: unknown): boolean {
  return value === true || value === "on" || value === "true" || value === "yes";
}

/**
 * Validates the whole activity input as untrusted data (SC-002). Reads only the named fields, so
 * a forged `userId`, `imported`, or `role` key has no effect. `today` is the server's UTC date.
 */
export function parseActivityInput(input: unknown, today: string): ParsedActivity {
  const raw: Record<string, unknown> =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const errors: ActivityFieldErrors = {};

  const date = parseDate(raw.date, today);
  if (date.error) errors.date = date.error;

  let type: ActivityType | undefined;
  if (isBlank(raw.type)) errors.type = "required";
  else if (isActivityType(raw.type)) type = raw.type;
  else errors.type = "invalid";

  let durationMinutes: number | undefined;
  if (isBlank(raw.durationMinutes)) errors.durationMinutes = "required";
  else {
    const duration = parseWholeNumber(raw.durationMinutes, 1, DURATION_MAX_MINUTES);
    if (duration.error) errors.durationMinutes = duration.error;
    else durationMinutes = duration.number;
  }

  let distanceKm: number | null = null;
  if (!isBlank(raw.distanceKm)) {
    const distance = parseDistance(raw.distanceKm);
    if (distance.error) errors.distanceKm = distance.error;
    else distanceKm = distance.number ?? null;
  }

  let elevationGainM: number | null = null;
  if (!isBlank(raw.elevationGainM)) {
    const elevation = parseWholeNumber(raw.elevationGainM, 0, ELEVATION_MAX_M);
    if (elevation.error) errors.elevationGainM = elevation.error;
    else elevationGainM = elevation.number ?? null;
  }

  let effort: number | null = null;
  if (!isBlank(raw.effort)) {
    const parsed = parseWholeNumber(raw.effort, EFFORT_MIN, EFFORT_MAX);
    if (parsed.error) errors.effort = parsed.error;
    else effort = parsed.number ?? null;
  }

  let notes: string | null = null;
  if (!isBlank(raw.notes)) {
    if (typeof raw.notes !== "string" || CONTROL_CHARACTERS.test(raw.notes)) {
      errors.notes = "invalid";
    } else if (raw.notes.trim().length > NOTES_MAX_LENGTH) {
      errors.notes = "too_long";
    } else {
      notes = raw.notes.trim();
    }
  }

  if (Object.keys(errors).length > 0 || !date.date || !type || durationMinutes === undefined) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      date: date.date,
      type,
      durationMinutes,
      distanceKm,
      elevationGainM,
      effort,
      notes,
      onlyTotals: parseOnlyTotals(raw.onlyTotals),
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Activity ids are UUIDs; anything else cannot name an activity. */
export function isActivityId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
