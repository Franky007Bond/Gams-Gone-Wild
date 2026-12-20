import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { readAstroContext } from "@/server/astro/commands";
import { needsSetup } from "@/server/profile/commands";
import { PageViewTracker } from "@/ui/analytics/PageViewTracker";
import { AstroProvider } from "@/ui/astro/AstroProvider";
import { AppShell } from "@/ui/shell/AppShell";
import { readOwnUnseenBadges } from "@/server/badges/commands";
import { UnseenBadges } from "@/ui/badges/UnseenBadges";
import { markBadgesSeenAction, reportEventAction } from "./actions";

// Frame for the signed-in screens. The signed-out screens (/join, /sign-in) and first-time setup
// (/setup) sit outside this group and keep their own frame. A signed-in member who has not yet
// given a display name and avatar and acknowledged the privacy note is sent to /setup before
// normal app access (FR-1.7, FR-1.9). That redirect steers people; it is not the access control,
// which stays on the server for every read and write (SC-001). The Organizer entry stays hidden
// until the role read model supplies `isOrganizer`; the server enforces Organizer access either way.
// The live Astro lines and the member's Quiet Astro setting are read once here and handed to every
// Astro moment below (FR-12.1, FR-12.3); if either cannot be read, moments show their fixed text.
export default async function AppLayout({ children }: { children: ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  const [astro, unseenBadges] = await Promise.all([readAstroContext(), readOwnUnseenBadges()]);
  return (
    <AstroProvider lines={astro?.lines ?? []} quiet={astro?.quiet ?? false}>
      <AppShell>
        <PageViewTracker report={reportEventAction} />
        <UnseenBadges badges={unseenBadges ?? []} markSeen={markBadgesSeenAction} />
        {children}
      </AppShell>
    </AstroProvider>
  );
}
