import { describe, expect, it } from "vitest";
import {
  AVATAR_EMOJIS,
  DISPLAY_NAME_MAX_LENGTH,
  isAvatarEmoji,
  parseAvatar,
  parseCheckbox,
  parseDisplayName,
  parseSettingsInput,
  parseSetupInput,
} from "./profile";

const AVATAR = AVATAR_EMOJIS[0];

describe("display name", () => {
  it("trims and collapses whitespace", () => {
    expect(parseDisplayName("  Ada   Lovelace ")).toEqual({ ok: true, value: "Ada Lovelace" });
  });

  it("rejects empty, blank, and non-text values as required", () => {
    for (const value of ["", "   ", undefined, null, 42, {}, new File([], "x")]) {
      expect(parseDisplayName(value)).toEqual({ ok: false, error: "required" });
    }
  });

  it("rejects control and bidirectional characters", () => {
    for (const value of ["Ada\u0000", "Ada\u007f", "A\u202Eda", "A\u2066da", "Ada\u200F"]) {
      expect(parseDisplayName(value)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("allows exactly the maximum length and rejects one more", () => {
    expect(parseDisplayName("a".repeat(DISPLAY_NAME_MAX_LENGTH)).ok).toBe(true);
    expect(parseDisplayName("a".repeat(DISPLAY_NAME_MAX_LENGTH + 1))).toEqual({
      ok: false,
      error: "too_long",
    });
  });

  it("counts characters, not UTF-16 units", () => {
    expect(parseDisplayName("🐐".repeat(DISPLAY_NAME_MAX_LENGTH)).ok).toBe(true);
  });

  it("keeps markup as plain text for the renderer to escape", () => {
    expect(parseDisplayName("<b>Ada</b>")).toEqual({ ok: true, value: "<b>Ada</b>" });
  });
});

describe("avatar (emoji only until approved artwork, FR-1.8, DQ-1)", () => {
  it("accepts every emoji in the picker", () => {
    for (const emoji of AVATAR_EMOJIS)
      expect(parseAvatar(emoji)).toEqual({ ok: true, value: emoji });
    expect(isAvatarEmoji(AVATAR)).toBe(true);
  });

  it("rejects anything outside the picker, including Astro poses and free text", () => {
    for (const value of ["astro:wave", "astro_pose", "x", "😀😀", "<img>", "🐐 ", 7, null]) {
      expect(parseAvatar(value)).toMatchObject({ ok: false });
    }
  });

  it("asks for an avatar when none is sent", () => {
    expect(parseAvatar("")).toEqual({ ok: false, error: "required" });
    expect(parseAvatar(undefined)).toEqual({ ok: false, error: "required" });
  });

  it("has no duplicates", () => {
    expect(new Set(AVATAR_EMOJIS).size).toBe(AVATAR_EMOJIS.length);
  });
});

describe("checkbox", () => {
  it("is on only for the exact value 'on'", () => {
    expect(parseCheckbox("on")).toBe(true);
    for (const value of ["true", "1", "ON", "", null, undefined, true, "on "]) {
      expect(parseCheckbox(value)).toBe(false);
    }
  });
});

describe("AC-01 setup needs a name, an avatar, and the privacy acknowledgement", () => {
  const valid = {
    displayName: "Ada",
    avatar: AVATAR,
    privacyAcknowledged: "on",
    weeklyEmail: null,
  };

  it("accepts a complete form", () => {
    expect(parseSetupInput(valid)).toEqual({
      ok: true,
      value: { profile: { displayName: "Ada", avatar: AVATAR }, weeklyEmailOptIn: false },
    });
  });

  it("refuses setup without the acknowledgement", () => {
    for (const privacyAcknowledged of [null, undefined, "", "off", "true"]) {
      expect(parseSetupInput({ ...valid, privacyAcknowledged })).toEqual({
        ok: false,
        errors: { privacy: "required" },
      });
    }
  });

  it("reports every problem at once", () => {
    expect(
      parseSetupInput({
        displayName: "",
        avatar: "x",
        privacyAcknowledged: null,
        weeklyEmail: "on",
      }),
    ).toEqual({
      ok: false,
      errors: { displayName: "required", avatar: "invalid", privacy: "required" },
    });
  });
});

describe("AC-02 skipped optional steps are represented correctly", () => {
  it("a skipped email step is stored as not opted in", () => {
    const parsed = parseSetupInput({
      displayName: "Ada",
      avatar: AVATAR,
      privacyAcknowledged: "on",
      weeklyEmail: undefined,
    });
    expect(parsed.ok && parsed.value.weeklyEmailOptIn).toBe(false);
  });

  it("an opted-in email step is stored as opted in", () => {
    const parsed = parseSetupInput({
      displayName: "Ada",
      avatar: AVATAR,
      privacyAcknowledged: "on",
      weeklyEmail: "on",
    });
    expect(parsed.ok && parsed.value.weeklyEmailOptIn).toBe(true);
  });
});

describe("AC-03 settings carry only the member's own editable fields", () => {
  it("parses the profile and the three preferences", () => {
    expect(
      parseSettingsInput({
        displayName: " Bo ",
        avatar: AVATAR,
        weeklyEmail: "on",
        quietAstro: "on",
        groupComparison: null,
      }),
    ).toEqual({
      ok: true,
      value: {
        profile: { displayName: "Bo", avatar: AVATAR },
        preferences: { weeklyEmailOptIn: true, quietAstro: true, groupComparison: false },
      },
    });
  });

  it("never produces an id, owner, role, or acknowledgement field", () => {
    const parsed = parseSettingsInput({
      displayName: "Bo",
      avatar: AVATAR,
      weeklyEmail: null,
      quietAstro: null,
      groupComparison: null,
      id: "someone-else",
      role: "organizer",
      privacyAcknowledged: "on",
    } as never);
    expect(parsed.ok && JSON.stringify(parsed.value)).not.toMatch(/someone-else|organizer|privacy/);
  });

  it("rejects a bad name or avatar and writes nothing", () => {
    expect(
      parseSettingsInput({
        displayName: "",
        avatar: "nope",
        weeklyEmail: "on",
        quietAstro: "on",
        groupComparison: "on",
      }),
    ).toEqual({ ok: false, errors: { displayName: "required", avatar: "invalid" } });
  });
});
