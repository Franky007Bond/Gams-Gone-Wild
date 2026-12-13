// Profile and settings rules (REQ-004; FR-1.7-FR-1.10, FR-1.12; SC-002, SC-003). Pure functions
// with no React, Next.js, or vendor types (DR-2, DR-5). Every input is untrusted browser text and
// is validated here before anything is stored.
import type { MemberProfileView, MemberSettingsView } from "./views";

/**
 * The emoji avatar picker (FR-1.8). Until approved Astro artwork exists (DQ-1, DEFERRED) the picker
 * offers emoji only, and only from this list, so a member cannot store arbitrary text as an avatar.
 * The specific set is PROVISIONAL: the specification does not name one.
 */
export const AVATAR_EMOJIS = [
  "🏔️",
  "⛰️",
  "🥾",
  "🧗",
  "🚵",
  "🏃",
  "🥶",
  "🌲",
  "🦌",
  "🐐",
  "🦅",
  "🦊",
  "🐻",
  "🦉",
  "🌄",
  "⭐",
] as const;
export type AvatarEmoji = (typeof AVATAR_EMOJIS)[number];

export function isAvatarEmoji(value: unknown): value is AvatarEmoji {
  return (AVATAR_EMOJIS as readonly unknown[]).includes(value);
}

/** PROVISIONAL: the specification gives no display-name length; this only stops absurd values. */
export const DISPLAY_NAME_MAX_LENGTH = 40;

// Control characters, plus the bidirectional controls that can make a name read as another name.
const FORBIDDEN_IN_NAME = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

export type ProfileField = "displayName" | "avatar" | "privacy";
export type ProfileFieldError = "required" | "too_long" | "invalid";
export type ProfileFieldErrors = Partial<Record<ProfileField, ProfileFieldError>>;

/** The typed text, handed back so a rejected form does not wipe what the member entered. */
export interface ProfileFormValues {
  displayName?: string;
  avatar?: string;
}

/** What a member may set on their profile. No id and no avatar kind other than emoji (SC-002). */
export interface ProfileDraft {
  displayName: string;
  avatar: AvatarEmoji;
}

/** The optional and editable preferences (FR-1.10, FR-1.12). Booleans only. */
export interface PreferencesDraft {
  weeklyEmailOptIn: boolean;
  quietAstro: boolean;
  groupComparison: boolean;
}

export interface SetupDraft {
  profile: ProfileDraft;
  /** The optional email step. Skipping it means false (FR-1.10). */
  weeklyEmailOptIn: boolean;
}

export type ParsedProfile =
  { ok: true; value: ProfileDraft } | { ok: false; errors: ProfileFieldErrors };
export type ParsedSetup =
  { ok: true; value: SetupDraft } | { ok: false; errors: ProfileFieldErrors };
export type ParsedSettings =
  | { ok: true; value: { profile: ProfileDraft; preferences: PreferencesDraft } }
  | { ok: false; errors: ProfileFieldErrors };

export type ProfileFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "invalid"; errors: ProfileFieldErrors; values: ProfileFormValues }
  | { status: "unavailable"; values: ProfileFormValues };

/** Trims and collapses inner whitespace. Returns the name or the reason it is not usable. */
export function parseDisplayName(
  value: unknown,
): { ok: true; value: string } | { ok: false; error: ProfileFieldError } {
  if (typeof value !== "string") return { ok: false, error: "required" };
  const name = value.replace(/\s+/g, " ").trim();
  if (name.length === 0) return { ok: false, error: "required" };
  if (FORBIDDEN_IN_NAME.test(name)) return { ok: false, error: "invalid" };
  if ([...name].length > DISPLAY_NAME_MAX_LENGTH) return { ok: false, error: "too_long" };
  return { ok: true, value: name };
}

export function parseAvatar(
  value: unknown,
): { ok: true; value: AvatarEmoji } | { ok: false; error: ProfileFieldError } {
  if (typeof value !== "string" || value.length === 0) return { ok: false, error: "required" };
  return isAvatarEmoji(value) ? { ok: true, value } : { ok: false, error: "invalid" };
}

/** A checkbox is on only when the browser sent exactly "on". Anything else is off. */
export function parseCheckbox(value: unknown): boolean {
  return value === "on";
}

function parseProfileFields(input: { displayName: unknown; avatar: unknown }): ParsedProfile {
  const errors: ProfileFieldErrors = {};
  const name = parseDisplayName(input.displayName);
  const avatar = parseAvatar(input.avatar);
  if (!name.ok) errors.displayName = name.error;
  if (!avatar.ok) errors.avatar = avatar.error;
  if (!name.ok || !avatar.ok) return { ok: false, errors };
  return { ok: true, value: { displayName: name.value, avatar: avatar.value } };
}

/**
 * First-time setup (FR-1.7, FR-1.9, FR-1.10). The privacy acknowledgement is required: without
 * it nothing is stored. The optional email step is a plain yes/no and never blocks setup.
 */
export function parseSetupInput(input: {
  displayName: unknown;
  avatar: unknown;
  privacyAcknowledged: unknown;
  weeklyEmail: unknown;
}): ParsedSetup {
  const profile = parseProfileFields(input);
  const errors: ProfileFieldErrors = profile.ok ? {} : { ...profile.errors };
  if (!parseCheckbox(input.privacyAcknowledged)) errors.privacy = "required";
  if (!profile.ok || errors.privacy) return { ok: false, errors };
  return {
    ok: true,
    value: { profile: profile.value, weeklyEmailOptIn: parseCheckbox(input.weeklyEmail) },
  };
}

/** Settings form (FR-1.12): the profile fields plus the three preferences. */
export function parseSettingsInput(input: {
  displayName: unknown;
  avatar: unknown;
  weeklyEmail: unknown;
  quietAstro: unknown;
  groupComparison: unknown;
}): ParsedSettings {
  const profile = parseProfileFields(input);
  if (!profile.ok) return profile;
  return {
    ok: true,
    value: {
      profile: profile.value,
      preferences: {
        weeklyEmailOptIn: parseCheckbox(input.weeklyEmail),
        quietAstro: parseCheckbox(input.quietAstro),
        groupComparison: parseCheckbox(input.groupComparison),
      },
    },
  };
}

/** The member's own profile and settings, as the Settings screen shows them (FR-1.12). */
export interface OwnSettingsView {
  profile: MemberProfileView;
  settings: MemberSettingsView;
}

/** Whether the member has finished first-time setup: a profile and an acknowledged privacy note. */
export type SetupStatus = "needed" | "complete";
