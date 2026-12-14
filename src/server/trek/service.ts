// Application rules for the trek start date (REQ-016; FR-9.5 to FR-9.8, FR-10.5; SC-001, SC-003).
// Depends only on the port below, never on Supabase or Next.js types (DR-2, DR-5). Any signed-in
// member may read the countdown; only an Organizer may read the setting or change it, and the
// role is checked here on every call and again by the database policy (SC-001).
import {
  parseTrekDate,
  trekCountdown,
  type TrekCountdownView,
  type TrekDateFormState,
} from "@/domain/trek";
import type { SessionUser } from "@/server/access/service";

export interface TrekStore {
  isOrganizer(userId: string): Promise<boolean>;
  /** The stored date as `YYYY-MM-DD`, or null. Members read it through the `group_info` view. */
  readTrekDate(): Promise<string | null>;
  /** Stores the date, or removes it with null. Says whether the settings row was changed. */
  writeTrekDate(date: string | null): Promise<boolean>;
}

export interface TrekDeps {
  store: TrekStore;
  now: () => Date;
}

/**
 * FR-9.6, FR-9.7: the countdown for the home screen, or null when there is no date (or it has
 * passed). It carries the date and the days and weeks to go, and nothing else (FR-9.8).
 */
export async function readCountdown(deps: TrekDeps): Promise<TrekCountdownView | null> {
  const date = await deps.store.readTrekDate();
  return trekCountdown(date, deps.now().toISOString().slice(0, 10));
}

export type TrekSettingResult =
  { status: "ok"; date: string | null } | { status: "forbidden" } | { status: "unavailable" };

/** The date as an Organizer sees it in the form. */
export async function readTrekSetting(
  deps: TrekDeps,
  member: SessionUser,
): Promise<TrekSettingResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    return { status: "ok", date: await deps.store.readTrekDate() };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * FR-9.5: an Organizer sets the trek start date, or removes it with an empty value (FR-9.7). The
 * role is checked before the value is read, so a Member learns nothing about what is valid.
 */
export async function saveTrekDate(
  deps: TrekDeps,
  member: SessionUser,
  raw: unknown,
): Promise<TrekDateFormState> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
    const parsed = parseTrekDate(raw);
    if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
    if (!(await deps.store.writeTrekDate(parsed.date))) return { status: "unavailable" };
    return { status: "saved", cleared: parsed.date === null };
  } catch {
    return { status: "unavailable" };
  }
}
