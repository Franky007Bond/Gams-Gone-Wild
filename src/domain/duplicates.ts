// Possible-duplicate rule for imports (REQ-009; FR-3.10). Pure: it compares values and nothing
// else, so it cannot reach another member's data. The caller passes only the signed-in member's
// own activities.

/** The three values FR-3.10 compares. */
export interface DuplicateKey {
  date: string;
  durationMinutes: number;
  distanceKm: number | null;
}

/**
 * True when an existing activity has the same date, duration, and distance (FR-3.10). Distances
 * are kept to one decimal place, so they compare exactly. Two activities that both have no
 * distance count as the same distance. PROVISIONAL: the specification does not say how a missing
 * distance compares; this errs toward a warning, which the member can always dismiss.
 */
export function isPossibleDuplicate(candidate: DuplicateKey, existing: DuplicateKey[]): boolean {
  return existing.some(
    (other) =>
      other.date === candidate.date &&
      other.durationMinutes === candidate.durationMinutes &&
      other.distanceKm === candidate.distanceKm,
  );
}
