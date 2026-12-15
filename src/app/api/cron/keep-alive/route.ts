// Daily keep-alive trigger (REQ-022; SC-014). Vercel Cron calls this with GET once a day
// (vercel.json). Read-only. Without `Authorization: Bearer <CRON_SECRET>` it refuses and does
// nothing. Only GET is exported, so every other method gets 405.
import { handleKeepAliveRequest } from "@/server/jobs/commands";

export async function GET(request: Request) {
  const result = await handleKeepAliveRequest(request.headers.get("authorization"));
  return Response.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
