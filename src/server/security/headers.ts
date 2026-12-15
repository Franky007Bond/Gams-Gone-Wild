// Response headers that keep URL material out of referrers (REQ-024; SC-012, SC-004). Server-only
// configuration, read by next.config.ts. Two pages are opened with a secret in the address: the
// magic-link callback (`?code=`) and the unsubscribe confirmation (`?t=`). Neither may leak that
// address to another site through the Referer header, and no other page sends more than the origin.
//
// Only the referrer policy lives here. A Content-Security-Policy and the other hardening headers are
// not specified yet (REQ-025, REQ-027), so none is invented.

export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

/** Cross-origin requests from any page carry the origin only, never a path or query. */
export const DEFAULT_REFERRER_POLICY = "strict-origin-when-cross-origin";

/** Pages whose address holds a secret send no referrer at all. */
export const SECRET_URL_PATHS = ["/auth/callback", "/unsubscribe"] as const;

/**
 * The rules in the order Next.js applies them: a later rule wins for the same header, so the
 * secret-URL pages come after the default.
 */
export function securityHeaderRules(): HeaderRule[] {
  return [
    {
      source: "/:path*",
      headers: [{ key: "Referrer-Policy", value: DEFAULT_REFERRER_POLICY }],
    },
    ...SECRET_URL_PATHS.map((path) => ({
      source: path,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    })),
  ];
}
