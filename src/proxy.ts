import type { NextRequest } from "next/server";
import { refreshSession } from "@/server/adapters/supabase-session";

export function proxy(request: NextRequest) {
  return refreshSession(request);
}

export const config = {
  // Everything except static assets and image optimization.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};
