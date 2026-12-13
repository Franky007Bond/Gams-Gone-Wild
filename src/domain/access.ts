// Access rules for invite-only passwordless admission (REQ-003; FR-1.1-FR-1.4, FR-1.11; SC-001,
// SC-002). Pure functions: every input is untrusted and is validated here before any provider call.
import { createHash, timingSafeEqual } from "node:crypto";

export const EMAIL_MAX_LENGTH = 254;
export const INVITE_CODE_MAX_LENGTH = 128;
export const AUTH_CODE_MAX_LENGTH = 2048;

/** Outcome of a join or new-link request. Carries no personal data and no account facts. */
export type AccessStatus = "sent" | "invalid_input" | "invalid_invite" | "unavailable";

export interface AccessFormState {
  status: "idle" | AccessStatus;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** Returns the trimmed, lower-cased email, or null when the value is not a plausible address. */
export function parseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH) return null;
  if (CONTROL_CHARACTERS.test(email)) return null;
  return EMAIL_PATTERN.test(email) ? email : null;
}

/** Returns the trimmed invite code, or null when it is empty, too long, or not text. */
export function parseInviteCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim();
  if (code.length === 0 || code.length > INVITE_CODE_MAX_LENGTH) return null;
  return CONTROL_CHARACTERS.test(code) ? null : code;
}

/** Returns the one-time code from the magic-link callback, or null when it is unusable. */
export function parseAuthCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > AUTH_CODE_MAX_LENGTH) return null;
  return CONTROL_CHARACTERS.test(value) ? null : value;
}

/**
 * Compares the supplied invite code with the current one in constant time. A code that an
 * Organizer has since replaced no longer matches, which is what "expired" means (FR-1.4, FR-1.6).
 */
export function inviteCodeMatches(supplied: string, current: string): boolean {
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(current).digest();
  return timingSafeEqual(a, b);
}
