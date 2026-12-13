// Number and date formatting for the analysis screen. Presentation only: the values themselves
// come from the domain read model.

/** 95 -> "1 h 35 min", 60 -> "1 h", 25 -> "25 min", 0 -> "0 min". */
export function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function formatKm(km: number): string {
  return `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
}

export function formatMeters(meters: number): string {
  return `${Math.round(meters)} m`;
}

function utcDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** "Mon 8" for a daily bar. */
export function formatDay(date: string): string {
  return utcDate(date).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "8 Dec" for the Monday that starts a week. */
export function formatWeekStart(date: string): string {
  return utcDate(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
