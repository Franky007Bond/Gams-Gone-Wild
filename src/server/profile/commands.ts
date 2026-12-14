// Application commands for first-time setup and Settings (OD-003). Called by Server Components and
// Server Actions. Each one verifies the member first (SC-001), reads only the fields it names from
// the form (SC-002), and returns view models, never rows (SC-003).
import { cookies } from "next/headers";
import type { OwnSettingsView, ProfileFormState, ProfileFormValues } from "@/domain/profile";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import { createProfileStore } from "@/server/adapters/supabase-profile";
import { recordEvent } from "@/server/analytics/events";
import {
  completeSetup,
  readOwnSettings,
  saveMemberSettings,
  setupStatus,
  type ProfileDeps,
} from "./service";

async function deps(): Promise<ProfileDeps> {
  const store = await cookies();
  return {
    store: createProfileStore({
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      set: (name, value, options) => store.set(name, value, options),
    }),
    now: () => new Date(),
    countEvent: (name) => recordEvent(name),
  };
}

/** The typed text, for handing back when a form is rejected. Non-text entries are dropped. */
function typedValues(formData: FormData): ProfileFormValues {
  const values: ProfileFormValues = {};
  for (const key of ["displayName", "avatar"] as const) {
    const value = formData.get(key);
    if (typeof value === "string") values[key] = value;
  }
  return values;
}

/**
 * For the signed-in shell (FR-1.7, FR-1.9): true when a verified member has not finished setup.
 * False when nobody is signed in (the signed-out screens stay reachable) and also when persistence
 * cannot be read: this only steers the member to the setup screen. It is not an access control,
 * every data read and write is authorized on its own (SC-001), so a failed read must not lock
 * people out of the shell.
 */
export async function needsSetup(): Promise<boolean> {
  try {
    const member = await getCurrentMember();
    if (!member) return false;
    return (await setupStatus(await deps(), member)) === "needed";
  } catch {
    return false;
  }
}

/** For the setup screen: whether the member has already finished it. Throws when unavailable. */
export async function readSetupComplete(): Promise<boolean> {
  const member = await requireMember();
  return (await setupStatus(await deps(), member)) === "complete";
}

/** For the Settings screen. Null until setup is done. Throws when persistence is unavailable. */
export async function readOwnProfileSettings(): Promise<OwnSettingsView | null> {
  const member = await requireMember();
  return readOwnSettings(await deps(), member);
}

/** The setup form (FR-1.7-FR-1.10). Reads only the four fields it names. */
export async function submitSetup(formData: FormData): Promise<ProfileFormState> {
  const member = await requireMember();
  try {
    const result = await completeSetup(await deps(), member, {
      displayName: formData.get("displayName"),
      avatar: formData.get("avatar"),
      privacyAcknowledged: formData.get("privacyAcknowledged"),
      weeklyEmail: formData.get("weeklyEmail"),
    });
    if (result.status === "saved") return result;
    if (result.status === "invalid") {
      return { status: "invalid", errors: result.errors, values: typedValues(formData) };
    }
    return { status: "unavailable", values: typedValues(formData) };
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}

/** The Settings form (FR-1.12). Reads only the five fields it names. */
export async function submitSettings(formData: FormData): Promise<ProfileFormState> {
  const member = await requireMember();
  try {
    const result = await saveMemberSettings(await deps(), member, {
      displayName: formData.get("displayName"),
      avatar: formData.get("avatar"),
      weeklyEmail: formData.get("weeklyEmail"),
      quietAstro: formData.get("quietAstro"),
      groupComparison: formData.get("groupComparison"),
    });
    if (result.status === "saved") return result;
    if (result.status === "invalid") {
      return { status: "invalid", errors: result.errors, values: typedValues(formData) };
    }
    return { status: "unavailable", values: typedValues(formData) };
  } catch {
    return { status: "unavailable", values: typedValues(formData) };
  }
}
