import type { ReactNode } from "react";
import { AppShell } from "@/ui/shell/AppShell";

// Frame for the signed-in screens. The signed-out screens (/join, /sign-in) sit outside this
// group and keep their own frame. The Organizer entry stays hidden until the profile and role
// read model supplies `isOrganizer`; the server enforces Organizer access either way.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
