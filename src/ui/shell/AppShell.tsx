import type { ReactNode } from "react";
import { text } from "@/ui/text";
import { AppNavigation } from "./AppNavigation";

// The signed-in frame: skip link, phone bottom bar or desktop sidebar, and the content area.
// It owns no data and no rules (DR-1, DR-3). Role comes in as an explicit boolean so no
// session or profile object crosses into presentation (SC-003).
export function AppShell({
  children,
  isOrganizer = false,
}: {
  children: ReactNode;
  isOrganizer?: boolean;
}) {
  return (
    <div className="gw-shell">
      <a className="gw-skip-link" href="#main-content">
        {text.skipToContent}
      </a>
      <AppNavigation isOrganizer={isOrganizer} />
      <main id="main-content" className="gw-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
