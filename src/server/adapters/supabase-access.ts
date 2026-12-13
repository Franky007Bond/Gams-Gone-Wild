// Supabase Auth adapter for invite-only passwordless access (REQ-003; SC-001, SC-004, SC-012,
// SC-017). Server-only. There is no browser Supabase client: the session lives in HttpOnly
// cookies and every check runs here.
import { createServerClient } from "@supabase/ssr";
import type { AccessPort } from "@/server/access/service";
import { createAdminClient, isLocalUrl } from "./supabase-admin";

export interface CookieStore {
  getAll(): { name: string; value: string }[];
  set(
    name: string,
    value: string,
    options?: SessionCookieFlags & { maxAge?: number; expires?: Date; domain?: string },
  ): void;
}

export type AccessEnv = Record<string, string | undefined>;

export interface SessionCookieFlags {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
}

/**
 * The cookie flags OD-003 requires. `secure` is only relaxed for `next dev`, because Safari does
 * not store Secure cookies on http://localhost; every deployed build keeps it.
 */
export function sessionCookieFlags(env: AccessEnv = process.env): SessionCookieFlags {
  return { httpOnly: true, secure: env.NODE_ENV !== "development", sameSite: "lax", path: "/" };
}

/** Applies the required flags over whatever the Supabase library suggests. */
export function withSessionFlags<T extends object>(
  options: T | undefined,
  env: AccessEnv = process.env,
): T & SessionCookieFlags {
  return { ...options, ...sessionCookieFlags(env) } as T & SessionCookieFlags;
}

export interface AccessConfig {
  url: string;
  anonKey: string;
  siteUrl: string;
}

/** Reads and checks server configuration. Throws, so a misconfigured server fails closed. */
export function readAccessConfig(env: AccessEnv = process.env): AccessConfig {
  const url = env.SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY;
  const siteUrl = env.SITE_URL;
  if (!url || !anonKey || !siteUrl) {
    throw new Error("SUPABASE_URL, SUPABASE_ANON_KEY, and SITE_URL must be set on the server");
  }
  for (const value of [url, siteUrl]) {
    if (!value.startsWith("https://") && !isLocalUrl(value)) {
      throw new Error("Supabase and site URLs must use https (SC-017)");
    }
  }
  return { url, anonKey, siteUrl: siteUrl.replace(/\/+$/, "") };
}

export function createAccessPort(cookies: CookieStore, env: AccessEnv = process.env): AccessPort {
  const config = readAccessConfig(env);

  function sessionClient() {
    return createServerClient(config.url, config.anonKey, {
      cookieOptions: sessionCookieFlags(env),
      cookies: {
        getAll: () => cookies.getAll(),
        setAll: (list) => {
          for (const { name, value, options } of list) {
            cookies.set(name, value, withSessionFlags(options, env));
          }
        },
      },
    });
  }

  return {
    async getInviteCode() {
      const { data, error } = await createAdminClient(env)
        .from("group_settings")
        .select("invite_code")
        .maybeSingle();
      if (error) throw new Error("invite code lookup failed");
      return data?.invite_code ?? null;
    },

    async ensureMember(email) {
      const { error } = await createAdminClient(env).auth.admin.createUser({
        email,
        email_confirm: true,
      });
      // An existing member (or a removed person rejoining as a new one, FR-1.15) is fine.
      if (error && error.code !== "email_exists") throw new Error("could not admit member");
    },

    async sendLink(email) {
      const { error } = await sessionClient().auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: `${config.siteUrl}/auth/callback` },
      });
      if (error) throw new Error("could not send link");
    },

    async exchangeCode(code) {
      const { error } = await sessionClient().auth.exchangeCodeForSession(code);
      return !error;
    },

    async getUser() {
      // getUser() asks Supabase Auth to verify the token; getSession() would trust the cookie.
      const { data, error } = await sessionClient().auth.getUser();
      return error || !data.user ? null : { id: data.user.id };
    },
  };
}
