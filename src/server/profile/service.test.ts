import { describe, expect, it } from "vitest";
import { AVATAR_EMOJIS } from "@/domain/profile";
import type { MemberSettingsRow, ProfileRow } from "@/domain/records";
import {
  completeSetup,
  readOwnSettings,
  saveMemberSettings,
  setupStatus,
  type ProfileDeps,
  type ProfileStore,
} from "./service";

const ALICE = { id: "11111111-1111-4111-8111-111111111111" };
const BOB = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-14T10:00:00.000Z");
const AVATAR = AVATAR_EMOJIS[0];

/** An in-memory store with the same per-member scoping the real one has. */
function fakeStore(options: { failOn?: "saveProfile" | "saveSettings" | "getProfile" } = {}) {
  const profiles = new Map<string, ProfileRow>();
  const settings = new Map<string, MemberSettingsRow>();
  const calls: string[] = [];
  const store: ProfileStore = {
    async getProfile(userId) {
      calls.push("getProfile");
      if (options.failOn === "getProfile") throw new Error("down");
      return profiles.get(userId) ?? null;
    },
    async getSettings(userId) {
      calls.push("getSettings");
      return settings.get(userId) ?? null;
    },
    async saveProfile(userId, draft) {
      calls.push("saveProfile");
      if (options.failOn === "saveProfile") throw new Error("down");
      const row: ProfileRow = {
        id: userId,
        display_name: draft.displayName,
        avatar_kind: "emoji",
        avatar_value: draft.avatar,
        created_at: profiles.get(userId)?.created_at ?? NOW.toISOString(),
      };
      profiles.set(userId, row);
      return row;
    },
    async saveSettings(userId, fields) {
      calls.push("saveSettings");
      if (options.failOn === "saveSettings") throw new Error("down");
      const before = settings.get(userId);
      const row: MemberSettingsRow = {
        user_id: userId,
        privacy_acknowledged_at:
          fields.privacyAcknowledgedAt ?? before?.privacy_acknowledged_at ?? null,
        weekly_email_opt_in: fields.weeklyEmailOptIn ?? before?.weekly_email_opt_in ?? false,
        quiet_astro: fields.quietAstro ?? before?.quiet_astro ?? false,
        group_comparison: fields.groupComparison ?? before?.group_comparison ?? false,
        updated_at: NOW.toISOString(),
      };
      settings.set(userId, row);
      return row;
    },
  };
  const deps: ProfileDeps = { store, now: () => NOW };
  return { deps, profiles, settings, calls };
}

const SETUP = { displayName: "Ada", avatar: AVATAR, privacyAcknowledged: "on", weeklyEmail: null };
const SETTINGS = {
  displayName: "Ada",
  avatar: AVATAR,
  weeklyEmail: null,
  quietAstro: null,
  groupComparison: null,
};

describe("AC-01 first-time setup stores name, avatar, and acknowledgement before app access", () => {
  it("a new member needs setup", async () => {
    const { deps } = fakeStore();
    expect(await setupStatus(deps, ALICE)).toBe("needed");
  });

  it("completing setup stores the profile and the acknowledgement time, then unlocks the app", async () => {
    const { deps, profiles, settings } = fakeStore();
    expect(await completeSetup(deps, ALICE, SETUP)).toEqual({ status: "saved" });
    expect(profiles.get(ALICE.id)).toMatchObject({
      display_name: "Ada",
      avatar_kind: "emoji",
      avatar_value: AVATAR,
    });
    expect(settings.get(ALICE.id)?.privacy_acknowledged_at).toBe(NOW.toISOString());
    expect(await setupStatus(deps, ALICE)).toBe("complete");
  });

  it("without the acknowledgement nothing is stored and the member still needs setup", async () => {
    const { deps, profiles, settings, calls } = fakeStore();
    const result = await completeSetup(deps, ALICE, { ...SETUP, privacyAcknowledged: null });
    expect(result).toEqual({ status: "invalid", errors: { privacy: "required" } });
    expect(profiles.size + settings.size).toBe(0);
    expect(calls).toEqual([]);
    expect(await setupStatus(deps, ALICE)).toBe("needed");
  });

  it("an invalid name or avatar stores nothing", async () => {
    const { deps, profiles, settings } = fakeStore();
    const result = await completeSetup(deps, ALICE, {
      ...SETUP,
      displayName: " ",
      avatar: "astro",
    });
    expect(result).toMatchObject({ status: "invalid" });
    expect(profiles.size + settings.size).toBe(0);
  });

  it("a profile without an acknowledgement still needs setup", async () => {
    const { deps } = fakeStore({ failOn: "saveSettings" });
    expect(await completeSetup(deps, ALICE, SETUP)).toEqual({ status: "unavailable" });
    expect(await setupStatus(deps, ALICE)).toBe("needed");
  });

  it("a failed setup can be repeated safely", async () => {
    const broken = fakeStore({ failOn: "saveSettings" });
    await completeSetup(broken.deps, ALICE, SETUP);
    const retry = fakeStore();
    retry.profiles.set(ALICE.id, [...broken.profiles.values()][0]);
    expect(await completeSetup(retry.deps, ALICE, SETUP)).toEqual({ status: "saved" });
    expect(retry.profiles.size).toBe(1);
    expect(await setupStatus(retry.deps, ALICE)).toBe("complete");
  });

  it("reports unavailable when the store fails and does not claim success", async () => {
    const { deps } = fakeStore({ failOn: "saveProfile" });
    expect(await completeSetup(deps, ALICE, SETUP)).toEqual({ status: "unavailable" });
    expect(await setupStatus(deps, ALICE)).toBe("needed");
  });

  it("lets a failed read surface instead of reporting complete", async () => {
    const { deps } = fakeStore({ failOn: "getProfile" });
    await expect(setupStatus(deps, ALICE)).rejects.toThrow();
  });

  it("takes the member from the session, never from the form", async () => {
    const { deps, profiles } = fakeStore();
    await completeSetup(deps, ALICE, { ...SETUP, id: BOB.id, userId: BOB.id } as never);
    expect([...profiles.keys()]).toEqual([ALICE.id]);
  });
});

describe("AC-02 skipping the optional steps leaves a usable account", () => {
  it("a skipped email step stores 'not opted in' and the account is complete", async () => {
    const { deps, settings } = fakeStore();
    await completeSetup(deps, ALICE, SETUP);
    expect(settings.get(ALICE.id)?.weekly_email_opt_in).toBe(false);
    expect(await setupStatus(deps, ALICE)).toBe("complete");
  });

  it("an opted-in email step stores 'opted in'", async () => {
    const { deps, settings } = fakeStore();
    await completeSetup(deps, ALICE, { ...SETUP, weeklyEmail: "on" });
    expect(settings.get(ALICE.id)?.weekly_email_opt_in).toBe(true);
  });

  it("the other preferences start off and no goal is created", async () => {
    const { deps, settings } = fakeStore();
    await completeSetup(deps, ALICE, SETUP);
    expect(settings.get(ALICE.id)).toMatchObject({ quiet_astro: false, group_comparison: false });
  });
});

describe("AC-03 Settings changes only the calling member's own profile and preferences", () => {
  async function setUp() {
    const env = fakeStore();
    await completeSetup(env.deps, ALICE, SETUP);
    await completeSetup(env.deps, BOB, { ...SETUP, displayName: "Bob" });
    return env;
  }

  it("changes name, avatar, email, Quiet Astro, and group comparison", async () => {
    const { deps } = await setUp();
    const result = await saveMemberSettings(deps, ALICE, {
      displayName: "Ada L.",
      avatar: AVATAR_EMOJIS[3],
      weeklyEmail: "on",
      quietAstro: "on",
      groupComparison: "on",
    });
    expect(result).toEqual({ status: "saved" });
    expect(await readOwnSettings(deps, ALICE)).toEqual({
      profile: {
        id: ALICE.id,
        displayName: "Ada L.",
        avatar: { kind: "emoji", value: AVATAR_EMOJIS[3] },
      },
      settings: {
        privacyAcknowledged: true,
        weeklyEmailOptIn: true,
        quietAstro: true,
        groupComparison: true,
      },
    });
  });

  it("leaves every other member untouched", async () => {
    const { deps, profiles, settings } = await setUp();
    const bobProfile = { ...profiles.get(BOB.id)! };
    const bobSettings = { ...settings.get(BOB.id)! };
    await saveMemberSettings(deps, ALICE, { ...SETTINGS, quietAstro: "on", groupComparison: "on" });
    expect(profiles.get(BOB.id)).toEqual(bobProfile);
    expect(settings.get(BOB.id)).toEqual(bobSettings);
  });

  it("ignores any member id sent with the form", async () => {
    const { deps, profiles } = await setUp();
    await saveMemberSettings(deps, ALICE, { ...SETTINGS, displayName: "New", id: BOB.id } as never);
    expect(profiles.get(ALICE.id)?.display_name).toBe("New");
    expect(profiles.get(BOB.id)?.display_name).toBe("Bob");
  });

  it("turning a preference off is stored as off", async () => {
    const { deps, settings } = await setUp();
    await saveMemberSettings(deps, ALICE, { ...SETTINGS, quietAstro: "on" });
    await saveMemberSettings(deps, ALICE, { ...SETTINGS, quietAstro: null });
    expect(settings.get(ALICE.id)?.quiet_astro).toBe(false);
  });

  it("never touches the privacy acknowledgement", async () => {
    const { deps, settings } = await setUp();
    const before = settings.get(ALICE.id)?.privacy_acknowledged_at;
    await saveMemberSettings(deps, ALICE, { ...SETTINGS, privacyAcknowledged: "off" } as never);
    expect(settings.get(ALICE.id)?.privacy_acknowledged_at).toBe(before);
  });

  it("rejects invalid input and changes nothing", async () => {
    const { deps, profiles } = await setUp();
    const result = await saveMemberSettings(deps, ALICE, {
      ...SETTINGS,
      displayName: "",
      avatar: "x",
    });
    expect(result).toEqual({
      status: "invalid",
      errors: { displayName: "required", avatar: "invalid" },
    });
    expect(profiles.get(ALICE.id)?.display_name).toBe("Ada");
  });

  it("refuses to run before setup is complete and creates nothing", async () => {
    const { deps, profiles, settings } = fakeStore();
    expect(await saveMemberSettings(deps, ALICE, SETTINGS)).toEqual({ status: "unavailable" });
    expect(profiles.size + settings.size).toBe(0);
  });

  it("reports unavailable when the store fails", async () => {
    const env = await setUp();
    const broken = fakeStore({ failOn: "saveProfile" });
    broken.profiles.set(ALICE.id, env.profiles.get(ALICE.id)!);
    broken.settings.set(ALICE.id, env.settings.get(ALICE.id)!);
    expect(await saveMemberSettings(broken.deps, ALICE, SETTINGS)).toEqual({
      status: "unavailable",
    });
  });

  it("reads nothing before setup is done", async () => {
    const { deps } = fakeStore();
    expect(await readOwnSettings(deps, ALICE)).toBeNull();
  });
});

describe("REQ-019 FR-13.1 the weekly-email opt-in is counted by name only", () => {
  function counting(env: ReturnType<typeof fakeStore>, fail = false) {
    const names: unknown[][] = [];
    env.deps.countEvent = async (...args) => {
      names.push(args);
      if (fail) throw new Error("down");
      return true;
    };
    return names;
  }

  it("counts setup that opts in, and does not count setup that skips the step", async () => {
    const skipped = fakeStore();
    const none = counting(skipped);
    await completeSetup(skipped.deps, ALICE, SETUP);
    expect(none).toEqual([]);

    const opted = fakeStore();
    const one = counting(opted);
    await completeSetup(opted.deps, ALICE, { ...SETUP, weeklyEmail: "on" });
    expect(one).toEqual([["weekly_email_opt_in"]]);
  });

  it("counts Settings only when the box goes from off to on, not on every save", async () => {
    const env = fakeStore();
    await completeSetup(env.deps, ALICE, SETUP);
    const names = counting(env);
    await saveMemberSettings(env.deps, ALICE, { ...SETTINGS, weeklyEmail: "on" });
    expect(names).toHaveLength(1);
    await saveMemberSettings(env.deps, ALICE, { ...SETTINGS, weeklyEmail: "on" });
    expect(names).toHaveLength(1);
    await saveMemberSettings(env.deps, ALICE, { ...SETTINGS, weeklyEmail: null });
    await saveMemberSettings(env.deps, ALICE, { ...SETTINGS, weeklyEmail: "on" });
    expect(names).toHaveLength(2);
  });

  it("a counter that fails does not turn a saved change into an error", async () => {
    const env = fakeStore();
    const names = counting(env, true);
    expect(await completeSetup(env.deps, ALICE, { ...SETUP, weeklyEmail: "on" })).toEqual({
      status: "saved",
    });
    expect(await saveMemberSettings(env.deps, ALICE, { ...SETTINGS, weeklyEmail: null })).toEqual({
      status: "saved",
    });
    expect(await saveMemberSettings(env.deps, ALICE, { ...SETTINGS, weeklyEmail: "on" })).toEqual({
      status: "saved",
    });
    expect(names).toHaveLength(2);
  });

  it("without a counter nothing is counted and saving still works", async () => {
    const env = fakeStore();
    expect(await completeSetup(env.deps, ALICE, { ...SETUP, weeklyEmail: "on" })).toEqual({
      status: "saved",
    });
  });
});
