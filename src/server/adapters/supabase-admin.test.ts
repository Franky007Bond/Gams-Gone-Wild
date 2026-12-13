import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn(() => ({ marker: "client" })));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { createAdminClient } from "./supabase-admin";

describe("service-role admin client (SC-004, SC-017)", () => {
  beforeEach(() => createClient.mockClear());

  it("SC-004 refuses to start without server configuration", () => {
    expect(() => createAdminClient({})).toThrow(/must be set/);
    expect(() => createAdminClient({ SUPABASE_URL: "https://x.supabase.co" })).toThrow(
      /must be set/,
    );
  });

  it("SC-017 refuses a plain-http remote URL but allows local development", () => {
    const key = { SUPABASE_SERVICE_ROLE_KEY: "k" };
    expect(() => createAdminClient({ ...key, SUPABASE_URL: "http://example.com" })).toThrow(
      /https/,
    );
    expect(() =>
      createAdminClient({ ...key, SUPABASE_URL: "http://127.0.0.1:54321" }),
    ).not.toThrow();
    expect(() =>
      createAdminClient({ ...key, SUPABASE_URL: "http://localhost:54321" }),
    ).not.toThrow();
  });

  it("SC-004 creates a client that does not persist sessions", () => {
    createAdminClient({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" });
    expect(createClient).toHaveBeenCalledWith("https://x.supabase.co", "k", {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  it("falls back to process.env when no environment is passed", () => {
    vi.stubEnv("SUPABASE_URL", "https://y.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "kk");
    createAdminClient();
    expect(createClient).toHaveBeenCalledWith("https://y.supabase.co", "kk", expect.anything());
    vi.unstubAllEnvs();
  });
});
