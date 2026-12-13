// Magic-link callback (OD-003). The one-time code is exchanged for a cookie session and the
// browser is redirected at once, so the code never stays in the address bar or history (SC-012).
import { NextResponse, type NextRequest } from "next/server";
import { finishSignIn } from "@/server/access/commands";

export async function GET(request: NextRequest) {
  const signedIn = await finishSignIn(request.nextUrl.searchParams.get("code"));
  // Fixed targets only: no `next` parameter, so the callback cannot be used as an open redirect.
  const target = new URL(signedIn ? "/" : "/sign-in?link=invalid", request.url);
  const response = NextResponse.redirect(target, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
