import type { ReactNode } from "react";

// Single centred card for the signed-out screens (/join, /sign-in) on phone and desktop.
export function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <main className="gw-public">
      <div className="gw-card">{children}</div>
    </main>
  );
}
