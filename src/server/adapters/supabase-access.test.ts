import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getUser: vi.fn(),
  getSession: vi.fn(),
}));
const createServerClient = vi.hoisted(() => vi.fn());
const adminAuth = vi.hoisted(() => ({ createUser: vi.fn() }));
const adminFrom = vi.hoisted(() => vi.fn());

vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("./supabase-admin", () => ({
  createAdminClient: () => ({ auth: { admin: adminAuth }, from: adminFrom }),
  isLocalUrl: (url: string) => /^http:\/\/(127\.0\.0\.1|localhost)/.test(url),
}));

import {
  createAccessPort,
  readAccessConfig,
  sessionCookieFlags,
  withSessionFlags,
  type CookieStore,
} from "./supabase-access";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example/",
  NODE_ENV: "production",
};

function store(): CookieStore & { written: unknown[][] } {
  const written: unknown[][] = [];
  return {
    written,
    getAll: () => [{ name: "a", value: "b" }],
    set: (...args) => void written.push(args),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  createServerClient.mockImplementation(() => ({ auth }));
});

describe("session cookie flags (OD-003, SC-004)", () => {
  it("AC-03 sets HttpOnly, Secure, and SameSite=Lax in production", () => {
    expect(sessionCookieFlags({ NODE_ENV: "production" })).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("AC-03 overrides weaker flags the library suggests", () => {
    const flags = withSessionFlags(
      { httpOnly: false, secure: false, sameSite: "none", maxAge: 400 },
      { NODE_ENV: "production" },
    );
    expect(flags).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 400 });
  });

  it("only `next dev` may drop Secure, so http://localhost works", () => {
    expect(sessionCookieFlags({ NODE_ENV: "development" }).secure).toBe(false);
    expect(sessionCookieFlags({ NODE_ENV: "test" }).secure).toBe(true);
    expect(sessionCookieFlags({}).secure).toBe(true);
  });

  it("AC-03 every cookie the session client writes carries the required flags", async () => {
    const cookies = store();
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    await createAccessPort(cookies, env).exchangeCode("c");
    const options = createServerClient.mock.calls[0][2];
    options.cookies.setAll([{ name: "sb-token", value: "v", options: { httpOnly: false } }]);
    expect(options.cookieOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    expect(cookies.written[0]).toEqual([
      "sb-token",
      "v",
      { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
    ]);
    expect(options.cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
  });
});

describe("server configuration (SC-004, SC-017)", () => {
  it("fails closed when a value is missing", () => {
    expect(() => readAccessConfig({ ...env, SUPABASE_ANON_KEY: undefined })).toThrow(/must be set/);
    expect(() => readAccessConfig({ ...env, SITE_URL: undefined })).toThrow(/must be set/);
  });

  it("refuses plain http for remote hosts but allows local development", () => {
    expect(() => readAccessConfig({ ...env, SITE_URL: "http://gams.example" })).toThrow(/https/);
    expect(() => readAccessConfig({ ...env, SUPABASE_URL: "http://db.example" })).toThrow(/https/);
    expect(
      readAccessConfig({
        ...env,
        SUPABASE_URL: "http://127.0.0.1:54321",
        SITE_URL: "http://localhost:3000/",
      }),
    ).toMatchObject({ siteUrl: "http://localhost:3000" });
  });
});

describe("Supabase access port", () => {
  it("reads the invite code through the service-role client", async () => {
    adminFrom.mockReturnValue({
      select: () => ({ maybeSingle: async () => ({ data: { invite_code: "abc" }, error: null }) }),
    });
    expect(await createAccessPort(store(), env).getInviteCode()).toBe("abc");
    expect(adminFrom).toHaveBeenCalledWith("group_settings");
  });

  it("returns null without a row and throws on a lookup error", async () => {
    adminFrom.mockReturnValueOnce({
      select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
    });
    expect(await createAccessPort(store(), env).getInviteCode()).toBeNull();
    adminFrom.mockReturnValueOnce({
      select: () => ({ maybeSingle: async () => ({ data: null, error: { message: "x" } }) }),
    });
    await expect(createAccessPort(store(), env).getInviteCode()).rejects.toThrow();
  });

  it("creates a confirmed user, tolerates an existing one, and throws on other errors", async () => {
    const port = createAccessPort(store(), env);
    adminAuth.createUser.mockResolvedValueOnce({ error: null });
    await port.ensureMember("a@b.co");
    expect(adminAuth.createUser).toHaveBeenCalledWith({ email: "a@b.co", email_confirm: true });

    adminAuth.createUser.mockResolvedValueOnce({ error: { code: "email_exists" } });
    await expect(port.ensureMember("a@b.co")).resolves.toBeUndefined();

    adminAuth.createUser.mockResolvedValueOnce({ error: { code: "unexpected_failure" } });
    await expect(port.ensureMember("a@b.co")).rejects.toThrow();
  });

  it("AC-01 requests one link without creating users, returning to the fixed callback path", async () => {
    auth.signInWithOtp.mockResolvedValue({ error: null });
    await createAccessPort(store(), env).sendLink("a@b.co");
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(1);
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: "a@b.co",
      options: { shouldCreateUser: false, emailRedirectTo: "https://gams.example/auth/callback" },
    });
  });

  it("throws when the provider refuses to send a link", async () => {
    auth.signInWithOtp.mockResolvedValue({ error: { message: "rate limited" } });
    await expect(createAccessPort(store(), env).sendLink("a@b.co")).rejects.toThrow();
  });

  it("exchanges the callback code and reports failure for an invalid or used code", async () => {
    const port = createAccessPort(store(), env);
    auth.exchangeCodeForSession.mockResolvedValueOnce({ error: null });
    expect(await port.exchangeCode("good")).toBe(true);
    auth.exchangeCodeForSession.mockResolvedValueOnce({ error: { message: "used" } });
    expect(await port.exchangeCode("used")).toBe(false);
  });

  it("verifies the session with getUser() and never trusts getSession() (REQ-006 note, SC-001)", async () => {
    const port = createAccessPort(store(), env);
    auth.getUser.mockResolvedValueOnce({ data: { user: { id: "u1" } }, error: null });
    expect(await port.getUser()).toEqual({ id: "u1" });
    auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: { message: "expired" } });
    expect(await port.getUser()).toBeNull();
    expect(auth.getSession).not.toHaveBeenCalled();
  });
});
