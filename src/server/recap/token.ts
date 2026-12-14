// Unsubscribe link token (REQ-021; FR-9.4; SC-004). Server-only. The token is the member id plus a
// keyed hash of it, so a link can switch off one member's weekly email and nothing else, and
// cannot be made for another member without the secret. It carries no email, name, or data.
import { createHmac, timingSafeEqual } from "node:crypto";

const MIN_SECRET_LENGTH = 32;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PURPOSE = "weekly-email-unsubscribe:";

function mac(secret: string, userId: string): Buffer {
  return createHmac("sha256", secret).update(`${PURPOSE}${userId}`).digest();
}

function checkedSecret(secret: string | undefined): string {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error("UNSUBSCRIBE_SECRET must be set to at least 32 characters on the server");
  }
  return secret;
}

export function signUnsubscribeToken(userId: string, secret: string | undefined): string {
  if (!UUID.test(userId)) throw new Error("not a member id");
  return `${userId.toLowerCase()}.${mac(checkedSecret(secret), userId.toLowerCase()).toString("base64url")}`;
}

/** The member id the token was made for, or null for anything else. Never throws on bad input. */
export function verifyUnsubscribeToken(token: unknown, secret: string | undefined): string | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const [userId, signature, ...rest] = token.split(".");
  if (rest.length > 0 || userId === undefined || signature === undefined) return null;
  if (!UUID.test(userId)) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = mac(checkedSecret(secret), userId);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return userId;
}
