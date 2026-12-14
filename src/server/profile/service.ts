// Application rules for first-time setup and Settings (REQ-004; FR-1.7-FR-1.10, FR-1.12; SC-001,
// SC-002, SC-003). Depends only on the port below, never on Supabase or Next.js types (DR-2, DR-5).
// The member id always comes from the verified session; nothing in the input can name another
// member, so Settings can only ever change the caller's own profile and preferences (AC-03).
import type { AnalyticsEventName } from "@/domain/analytics-events";
import {
  parseSettingsInput,
  parseSetupInput,
  type OwnSettingsView,
  type PreferencesDraft,
  type ProfileDraft,
  type ProfileFieldErrors,
  type SetupStatus,
} from "@/domain/profile";
import { toMemberProfileView, toMemberSettingsView } from "@/domain/mappers";
import type { MemberSettingsRow, ProfileRow } from "@/domain/records";
import type { SessionUser } from "@/server/access/service";

/**
 * Persistence for the member's own profile and preferences. Every method is scoped to `userId`.
 * The Supabase adapter also runs under the member's own session, so the row-level policies enforce
 * the same rule independently (SC-001).
 */
export interface ProfileStore {
  getProfile(userId: string): Promise<ProfileRow | null>;
  getSettings(userId: string): Promise<MemberSettingsRow | null>;
  /** Creates or replaces the member's profile. Emoji avatars only (FR-1.8, DQ-1). */
  saveProfile(userId: string, draft: ProfileDraft): Promise<ProfileRow>;
  /**
   * Creates the settings row if needed and writes only the fields given. A field that is left out
   * keeps its stored value, so Settings can never clear the privacy acknowledgement.
   */
  saveSettings(
    userId: string,
    fields: Partial<PreferencesDraft> & { privacyAcknowledgedAt?: string },
  ): Promise<MemberSettingsRow>;
}

export interface ProfileDeps {
  store: ProfileStore;
  now: () => Date;
  /** Counts an analytics event by name (FR-13.1, SC-006). Optional: absent means nothing is counted. */
  countEvent?: (name: AnalyticsEventName) => Promise<boolean>;
}

/** A count that fails must never undo or hide a save that worked. */
async function countOptIn(deps: ProfileDeps): Promise<void> {
  try {
    await deps.countEvent?.("weekly_email_opt_in");
  } catch {
    // Ignored: counting is best effort.
  }
}

export type SaveResult =
  | { status: "saved" }
  | { status: "invalid"; errors: ProfileFieldErrors }
  | { status: "unavailable" };

/**
 * Whether the member may enter the app (FR-1.7, FR-1.9): they need a profile and an acknowledged
 * privacy note. A failed read is an error, not "complete", so the gate never opens by accident.
 */
export async function setupStatus(deps: ProfileDeps, member: SessionUser): Promise<SetupStatus> {
  const [profile, settings] = await Promise.all([
    deps.store.getProfile(member.id),
    deps.store.getSettings(member.id),
  ]);
  return profile && settings?.privacy_acknowledged_at ? "complete" : "needed";
}

/**
 * First-time setup. The profile is saved first and the acknowledgement last, so a failure half way
 * leaves the member "needed", and trying again is safe because both writes replace (AC-01).
 */
export async function completeSetup(
  deps: ProfileDeps,
  member: SessionUser,
  input: {
    displayName: unknown;
    avatar: unknown;
    privacyAcknowledged: unknown;
    weeklyEmail: unknown;
  },
): Promise<SaveResult> {
  const parsed = parseSetupInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    await deps.store.saveProfile(member.id, parsed.value.profile);
    await deps.store.saveSettings(member.id, {
      weeklyEmailOptIn: parsed.value.weeklyEmailOptIn,
      privacyAcknowledgedAt: deps.now().toISOString(),
    });
    if (parsed.value.weeklyEmailOptIn) await countOptIn(deps);
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}

/** The member's own profile and settings, or null before setup is done. Throws on a failed read. */
export async function readOwnSettings(
  deps: ProfileDeps,
  member: SessionUser,
): Promise<OwnSettingsView | null> {
  const [profile, settings] = await Promise.all([
    deps.store.getProfile(member.id),
    deps.store.getSettings(member.id),
  ]);
  if (!profile || !settings) return null;
  return { profile: toMemberProfileView(profile), settings: toMemberSettingsView(settings) };
}

/** Settings form (FR-1.12). Changes only the caller's own profile and preferences. */
export async function saveMemberSettings(
  deps: ProfileDeps,
  member: SessionUser,
  input: {
    displayName: unknown;
    avatar: unknown;
    weeklyEmail: unknown;
    quietAstro: unknown;
    groupComparison: unknown;
  },
): Promise<SaveResult> {
  const parsed = parseSettingsInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    // Settings is only for members who finished setup; this never creates the acknowledgement.
    if ((await setupStatus(deps, member)) !== "complete") return { status: "unavailable" };
    const before = await deps.store.getSettings(member.id);
    await deps.store.saveProfile(member.id, parsed.value.profile);
    await deps.store.saveSettings(member.id, parsed.value.preferences);
    // FR-13.1: an opt-in is counted when the box goes from off to on, not on every save.
    if (parsed.value.preferences.weeklyEmailOptIn && !before?.weekly_email_opt_in) {
      await countOptIn(deps);
    }
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}
