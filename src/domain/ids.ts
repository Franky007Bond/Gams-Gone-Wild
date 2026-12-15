// The one identifier check for the whole app (REQ-024; SC-002). Pure: no React, Next.js, or vendor
// imports (DR-2). Every id that arrives from a browser (a bound Server Action argument, a form
// field, a link token) is untrusted until it passes here, so a malformed value is refused before
// it reaches persistence instead of surfacing as a database error.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True only for a string in canonical UUID form. Rows and Auth users are all keyed by UUIDs. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
