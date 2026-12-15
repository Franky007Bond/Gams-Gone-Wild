// Weekly recap trigger (REQ-022; FR-9.3, SC-014). Vercel Cron calls this with GET on Sundays at
// 16:00 UTC (vercel.json). Without `Authorization: Bearer <CRON_SECRET>` it refuses and does
// nothing. Only GET is exported, so every other method gets 405.
import { handleWeeklyRecapRequest } from "@/server/jobs/commands";

// The sends are spaced to stay under the email provider's rate limit.
export const maxDuration = 60;

export async function GET(request: Request) {
  const result = await handleWeeklyRecapRequest(request.headers.get("authorization"));
  return Response.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
