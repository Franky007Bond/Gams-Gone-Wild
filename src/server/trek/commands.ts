// Application commands for the trek start date (REQ-016). Called by Server Components and Server
// Actions. Each one verifies the member first (SC-001), reads only the field it names from the
// form (SC-002), and returns view models, never rows (SC-003). Writes are Organizer-only.
import { cookies } from "next/headers";
import type { TrekCountdownView, TrekDateFormState } from "@/domain/trek";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import { createTrekStore } from "@/server/adapters/supabase-trek";
import { readCountdown, readTrekSetting, saveTrekDate, type TrekDeps } from "./service";

async function deps(): Promise<TrekDeps> {
  const store = await cookies();
  return {
    store: createTrekStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    now: () => new Date(),
  };
}

/** FR-9.6: the countdown, or null when nobody is signed in or no date is set (home stays open). */
export async function readCountdownIfSignedIn(): Promise<TrekCountdownView | null> {
  const member = await getCurrentMember();
  return member ? readCountdown(await deps()) : null;
}

/** For the Organizer page: the stored date, or "forbidden" for a Member. */
export async function readTrekSettingView(): Promise<
  { status: "ok"; date: string | null } | { status: "forbidden" | "unavailable" }
> {
  const member = await requireMember();
  try {
    return await readTrekSetting(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-9.5: saves or clears the date. Reads only `date` from the form. */
export async function submitTrekDate(formData: FormData): Promise<TrekDateFormState> {
  const member = await requireMember();
  try {
    return await saveTrekDate(await deps(), member, formData.get("date"));
  } catch {
    return { status: "unavailable" };
  }
}
