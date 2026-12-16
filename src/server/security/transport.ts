// Encrypted transport for configured provider and site addresses (REQ-027; SC-017, NFR-4.5).
// Every address the server reads from its environment and then calls or emails (Supabase, the
// public site origin used in magic links and unsubscribe links) passes through here, so a plain-http
// value fails closed instead of carrying application data in the clear.
//
// The one exception is a local development stack on this machine. It is refused on Vercel: Vercel
// always sets VERCEL_ENV (`production`, `preview`, `development`), so a deployed server never
// accepts `http://localhost`, whatever its configuration says.

export type TransportEnv = Record<string, string | undefined>;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True for an http address of this machine. Does not say whether local use is allowed. */
export function isLocalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Returns the address unchanged when it is https (or local http outside Vercel); throws otherwise.
 * The error names the setting, never the value, because an address can carry a key.
 */
export function requireEncryptedUrl(
  value: string,
  label: string,
  env: TransportEnv = process.env,
): string {
  let protocol: string;
  try {
    protocol = new URL(value).protocol;
  } catch {
    throw new Error(`${label} must be a valid https address (SC-017)`);
  }
  if (protocol === "https:") return value;
  if (isLocalUrl(value) && !env.VERCEL_ENV) return value;
  throw new Error(`${label} must use https (SC-017)`);
}
