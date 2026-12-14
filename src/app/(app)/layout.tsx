import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { needsSetup } from "@/server/profile/commands";
import { PageViewTracker } from "@/ui/analytics/PageViewTracker";
import { AppShell } from "@/ui/shell/AppShell";
import { reportEventAction } from "./actions";

// Frame for the signed-in screens. The signed-out screens (/join, /sign-in) and first-time setup
// (/setup) sit outside this group and keep their own frame. A signed-in member who has not yet
// given a display name and avatar and acknowledged the privacy note is sent to /setup before
// normal app access (FR-1.7, FR-1.9). That redirect steers people; it is not the access control,
// which stays on the server for every read and write (SC-001). The Organizer entry stays hidden
// until the role read model supplies `isOrganizer`; the server enforces Organizer access either way.
export default async function AppLayout({ children }: { children: ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  return (
    <AppShell>
      <PageViewTracker report={reportEventAction} />
      {children}
    </AppShell>
  );
}
