// Session refresh for the Next.js proxy (REQ-003: session refresh). Keeps the SSR cookie session
// alive on each request and re-applies the cookie flags. It authorizes nothing; protected pages
// and actions still verify the member themselves (SC-001).
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { requireEncryptedUrl } from "../security/transport";
import { withSessionFlags, type AccessEnv } from "./supabase-access";

export async function refreshSession(
  request: NextRequest,
  env: AccessEnv = process.env,
): Promise<NextResponse> {
  const url = env.SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  // Without configuration there is no session to refresh; pages that need one deny by default.
  if (!url || !anonKey) return response;
  // SC-017: the refresh token goes to this address, so a plain-http one is never contacted. The
  // access adapter refuses to start with it (REQ-003); here the page simply stays signed out.
  try {
    requireEncryptedUrl(url, "SUPABASE_URL", env);
  } catch {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) {
          response.cookies.set(name, value, withSessionFlags(options, env));
        }
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  try {
    await supabase.auth.getUser();
  } catch {
    // A provider outage must not take the whole site down; protected operations fail closed.
  }
  return response;
}
