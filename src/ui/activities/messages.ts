import type { ActivityField, ActivityFieldError } from "@/domain/activity";
import {
  DISTANCE_MAX_KM,
  DURATION_MAX_MINUTES,
  EFFORT_MAX,
  EFFORT_MIN,
  ELEVATION_MAX_M,
  NOTES_MAX_LENGTH,
} from "@/domain/activity";
import { text } from "@/ui/text";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** DD MMM YYYY, the human-facing date format (DESIGN.md). Built by hand to avoid time zones. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${day} ${name} ${year}` : iso;
}

/** Kilometres show one decimal place; minutes and metres are whole numbers (DESIGN.md). */
export function formatKm(value: number): string {
  return value.toFixed(1);
}

const RANGE_HINT: Partial<Record<ActivityField, string>> = {
  durationMinutes: `Use a whole number of minutes from 1 to ${DURATION_MAX_MINUTES}.`,
  distanceKm: `Use a distance from 0 to ${DISTANCE_MAX_KM} km.`,
  elevationGainM: `Use a whole number of metres from 0 to ${ELEVATION_MAX_M}.`,
  effort: `Pick a number from ${EFFORT_MIN} to ${EFFORT_MAX}.`,
};

/** The friendly message for one field error. Never echoes the member's input back as markup. */
export function fieldErrorMessage(field: ActivityField, error: ActivityFieldError): string {
  const messages = text.activity.errors;
  switch (error) {
    case "required":
      return messages.required;
    case "future_date":
      return messages.futureDate;
    case "too_long":
      return field === "notes"
        ? `${messages.tooLong} Notes can be up to ${NOTES_MAX_LENGTH} characters.`
        : messages.tooLong;
    case "out_of_range":
      return RANGE_HINT[field] ?? messages.outOfRange;
    case "invalid":
      return RANGE_HINT[field] ? `${messages.invalid} ${RANGE_HINT[field]}` : messages.invalid;
  }
}
