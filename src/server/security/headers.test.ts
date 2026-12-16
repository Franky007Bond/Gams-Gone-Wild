import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import {
  DEFAULT_REFERRER_POLICY,
  SECRET_URL_PATHS,
  STRICT_TRANSPORT_SECURITY,
  securityHeaderRules,
} from "./headers";

describe("REQ-024 SC-012 referrer policy", () => {
  it("every page sends the origin only to other sites", () => {
    const [all] = securityHeaderRules();
    expect(all?.source).toBe("/:path*");
    expect(all?.headers).toContainEqual({
      key: "Referrer-Policy",
      value: DEFAULT_REFERRER_POLICY,
    });
    expect(DEFAULT_REFERRER_POLICY).toBe("strict-origin-when-cross-origin");
  });

  it("REQ-027 SC-017 every page tells browsers to keep using https for two years", () => {
    const [all] = securityHeaderRules();
    expect(all?.headers).toContainEqual({
      key: "Strict-Transport-Security",
      value: STRICT_TRANSPORT_SECURITY,
    });
    expect(STRICT_TRANSPORT_SECURITY).toBe("max-age=63072000");
    expect(STRICT_TRANSPORT_SECURITY).not.toMatch(/includeSubDomains|preload/);
    // The secret-URL rules set only the referrer policy, so they do not drop the transport header.
    for (const rule of securityHeaderRules().slice(1)) {
      expect(rule.headers.map((header) => header.key)).toEqual(["Referrer-Policy"]);
    }
  });

  it("the magic-link callback and the unsubscribe page send no referrer at all", () => {
    const rules = securityHeaderRules().slice(1);
    expect(rules.map((rule) => rule.source)).toEqual([...SECRET_URL_PATHS]);
    expect(SECRET_URL_PATHS).toEqual(["/auth/callback", "/unsubscribe"]);
    for (const rule of rules) {
      expect(rule.headers).toEqual([{ key: "Referrer-Policy", value: "no-referrer" }]);
    }
  });

  it("the secret-URL rules come after the default, so they win for the same header", () => {
    const sources = securityHeaderRules().map((rule) => rule.source);
    expect(sources[0]).toBe("/:path*");
    expect(sources.slice(1)).not.toContain("/:path*");
  });

  it("Next.js is configured with exactly these rules", async () => {
    expect(await nextConfig.headers?.()).toEqual(securityHeaderRules());
  });
});
