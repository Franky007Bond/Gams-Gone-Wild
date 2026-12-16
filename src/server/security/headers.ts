// Response headers that keep URL material out of referrers (REQ-024; SC-012, SC-004). Server-only
// configuration, read by next.config.ts. Two pages are opened with a secret in the address: the
// magic-link callback (`?code=`) and the unsubscribe confirmation (`?t=`). Neither may leak that
// address to another site through the Referer header, and no other page sends more than the origin.
//
// The referrer policy and, from REQ-027 (SC-017), the transport-security header live here. A
// Content-Security-Policy and the other hardening headers are not specified, so none is invented.

export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

/**
 * SC-017: browsers that have seen the site over https use https for it for the next two years, so
 * a downgrade to plain http is refused by the browser. No `includeSubDomains` or `preload`: the
 * owner's domain and its other subdomains are not known, and preload cannot be taken back quickly.
 * Browsers ignore the header on plain-http responses, so local development is unaffected.
 */
export const STRICT_TRANSPORT_SECURITY = "max-age=63072000";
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
      headers: [
        { key: "Referrer-Policy", value: DEFAULT_REFERRER_POLICY },
        { key: "Strict-Transport-Security", value: STRICT_TRANSPORT_SECURITY },
      ],
    },
    ...SECRET_URL_PATHS.map((path) => ({
      source: path,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    })),
  ];
}
