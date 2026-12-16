import { describe, expect, it } from "vitest";
import { isLocalUrl, requireEncryptedUrl } from "./transport";

describe("REQ-027 AC-05 SC-017 encrypted transport for configured addresses", () => {
  it("accepts an https address unchanged", () => {
    expect(requireEncryptedUrl("https://x.supabase.co", "SUPABASE_URL", {})).toBe(
      "https://x.supabase.co",
    );
    expect(
      requireEncryptedUrl("https://gams.example/", "SITE_URL", { VERCEL_ENV: "production" }),
    ).toBe("https://gams.example/");
  });

  it("rejects plain http to a remote host, in every environment", () => {
    for (const env of [{}, { VERCEL_ENV: "production" }, { VERCEL_ENV: "preview" }]) {
      expect(() => requireEncryptedUrl("http://db.example", "SUPABASE_URL", env)).toThrow(
        /SUPABASE_URL must use https/,
      );
    }
  });

  it("rejects look-alikes of a local address and other schemes", () => {
    for (const value of [
      "http://localhost.evil.example",
      "http://127.0.0.1.evil.example",
      "http://evil.example/?x=http://localhost",
      "http://user@evil.example",
      "ws://localhost:3000",
      "ftp://x.example",
      "javascript:alert(1)",
    ]) {
      expect(() => requireEncryptedUrl(value, "SITE_URL", {}), value).toThrow(/SITE_URL/);
    }
  });

  it("rejects a value that is not an address, without echoing it", () => {
    expect(() => requireEncryptedUrl("not a url", "SITE_URL", {})).toThrow(
      "SITE_URL must be a valid https address (SC-017)",
    );
    // The message names the setting only: an address can carry a key or a password.
    expect(() => requireEncryptedUrl("http://k:secret@db.example", "X", {})).toThrow(
      "X must use https (SC-017)",
    );
  });

  it("allows http to this machine only when not running on Vercel", () => {
    for (const value of ["http://localhost:3000", "http://127.0.0.1:54321", "http://[::1]:3000"]) {
      expect(requireEncryptedUrl(value, "SITE_URL", {})).toBe(value);
      for (const env of ["production", "preview", "development"]) {
        expect(() => requireEncryptedUrl(value, "SITE_URL", { VERCEL_ENV: env }), value).toThrow(
          /must use https/,
        );
      }
    }
  });

  it("reads process.env when no environment is passed", () => {
    expect(() => requireEncryptedUrl("http://db.example", "SITE_URL")).toThrow(/https/);
  });

  it("isLocalUrl is true only for http on localhost, 127.0.0.1 or [::1]", () => {
    expect(isLocalUrl("http://localhost")).toBe(true);
    expect(isLocalUrl("https://localhost")).toBe(false);
    expect(isLocalUrl("http://localhost.evil.example")).toBe(false);
    expect(isLocalUrl("nonsense")).toBe(false);
  });
});
