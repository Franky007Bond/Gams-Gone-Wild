import type { Instrumentation } from "next";
import { reportCrash } from "@/server/monitoring/commands";

// Server crashes (REQ-020; FR-13.4, SC-007). Next calls this for an error in a Server Component,
// Route Handler, Server Action, or the proxy. Only the error goes on: the request (path, headers,
// cookies) and the route context are not forwarded, because a path or header can hold a member's
// token or details. The command keeps the error's kind and code places and drops its message.
export const onRequestError: Instrumentation.onRequestError = async (error) => {
  await reportCrash(error);
};
