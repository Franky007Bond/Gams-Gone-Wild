// Trigger check for the scheduled-job Route Handlers (REQ-022; SC-004, SC-014). Server-only.
// Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; anything else is refused. The secret is
// compared in constant time, so response timing says nothing about how much of a guess was right.
import { createHash, timingSafeEqual } from "node:crypto";

/** A shorter secret is a misconfiguration, so it authorizes nobody. */
export const MIN_CRON_SECRET_LENGTH = 32;
const MAX_TOKEN_LENGTH = 512;
const BEARER = /^Bearer ([\x21-\x7e]+)$/;

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/**
 * True only for exactly `Bearer <secret>`. A missing header, another scheme, an empty or oversized
 * value, extra words, or a server without a proper secret all give false. Both sides are hashed
 * first, so the compared buffers always have the same length and `timingSafeEqual` never throws.
 */
export function isAuthorizedCronRequest(
  authorization: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (typeof secret !== "string" || secret.length < MIN_CRON_SECRET_LENGTH) return false;
  if (typeof authorization !== "string") return false;
  const match = BEARER.exec(authorization);
  const token = match?.[1];
  if (token === undefined || token.length > MAX_TOKEN_LENGTH) return false;
  return timingSafeEqual(digest(token), digest(secret));
}
