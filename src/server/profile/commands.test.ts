import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "a", value: "b", path: "/" }]),
  set: vi.fn(),
}));
const requireMember = vi.hoisted(() => vi.fn());
const getCurrentMember = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  getProfile: vi.fn(),
  getSettings: vi.fn(),
  saveProfile: vi.fn(),
  saveSettings: vi.fn(),
}));
const createProfileStore = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/server/access/commands", () => ({ requireMember, getCurrentMember }));
vi.mock("@/server/adapters/supabase-profile", () => ({ createProfileStore }));

import { AVATAR_EMOJIS } from "@/domain/profile";
import {
  needsSetup,
  readOwnProfileSettings,
  readSetupComplete,
  submitSettings,
  submitSetup,
} from "./commands";

const ME = { id: "11111111-1111-4111-8111-111111111111" };
const AVATAR = AVATAR_EMOJIS[1];

function form(fields: Record<string, string | Blob>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const profileRow = {
  id: ME.id,
  display_name: "Ada",
  avatar_kind: "emoji",
  avatar_value: AVATAR,
  created_at: "2026-12-14T10:00:00Z",
};
const settingsRow = {
  user_id: ME.id,
  privacy_acknowledged_at: "2026-12-14T10:00:00Z",
  weekly_email_opt_in: false,
  quiet_astro: false,
  group_comparison: false,
  updated_at: "2026-12-14T10:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  requireMember.mockResolvedValue(ME);
  getCurrentMember.mockResolvedValue(ME);
  createProfileStore.mockReturnValue(store);
  store.getProfile.mockResolvedValue(profileRow);
  store.getSettings.mockResolvedValue(settingsRow);
  store.saveProfile.mockResolvedValue(profileRow);
  store.saveSettings.mockResolvedValue(settingsRow);
});

describe("needsSetup", () => {
  it("is false when nobody is signed in, and reads nothing", async () => {
    getCurrentMember.mockResolvedValue(null);
    expect(await needsSetup()).toBe(false);
    expect(store.getProfile).not.toHaveBeenCalled();
  });

  it("is true for a member without a profile", async () => {
    store.getProfile.mockResolvedValue(null);
    expect(await needsSetup()).toBe(true);
  });

  it("is true for a member who has not acknowledged the privacy note", async () => {
    store.getSettings.mockResolvedValue({ ...settingsRow, privacy_acknowledged_at: null });
    expect(await needsSetup()).toBe(true);
  });

  it("is false for a member who finished setup", async () => {
    expect(await needsSetup()).toBe(false);
  });

  it("is false when persistence cannot be read, so an outage does not lock people out of the shell", async () => {
    store.getProfile.mockRejectedValue(new Error("down"));
    expect(await needsSetup()).toBe(false);
  });

  it("is false when the session check itself fails", async () => {
    getCurrentMember.mockRejectedValue(new Error("down"));
    expect(await needsSetup()).toBe(false);
  });

  it("hands the adapter the request's cookies", async () => {
    await needsSetup();
    const cookies = createProfileStore.mock.calls[0][0];
    expect(cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    cookies.set("n", "v", { path: "/" });
    expect(cookieStore.set).toHaveBeenCalledWith("n", "v", { path: "/" });
  });
});

describe("reads", () => {
  it("readSetupComplete reports the member's status", async () => {
    expect(await readSetupComplete()).toBe(true);
    store.getSettings.mockResolvedValue(null);
    expect(await readSetupComplete()).toBe(false);
  });

  it("readOwnProfileSettings returns view models without raw rows", async () => {
    const view = await readOwnProfileSettings();
    expect(view).toEqual({
      profile: { id: ME.id, displayName: "Ada", avatar: { kind: "emoji", value: AVATAR } },
      settings: {
        privacyAcknowledged: true,
        weeklyEmailOptIn: false,
        quietAstro: false,
        groupComparison: false,
      },
    });
    expect(JSON.stringify(view)).not.toMatch(/privacy_acknowledged_at|user_id|created_at/);
  });

  it("requires a verified member", async () => {
    requireMember.mockRejectedValue(new Error("redirect"));
    await expect(readOwnProfileSettings()).rejects.toThrow("redirect");
    await expect(readSetupComplete()).rejects.toThrow("redirect");
    expect(store.getProfile).not.toHaveBeenCalled();
  });
});

describe("submitSetup", () => {
  const fields = { displayName: "Ada", avatar: AVATAR, privacyAcknowledged: "on" };

  it("saves for the verified member", async () => {
    expect(await submitSetup(form(fields))).toEqual({ status: "saved" });
    expect(store.saveProfile).toHaveBeenCalledWith(ME.id, { displayName: "Ada", avatar: AVATAR });
    expect(store.saveSettings).toHaveBeenCalledWith(
      ME.id,
      expect.objectContaining({
        weeklyEmailOptIn: false,
        privacyAcknowledgedAt: expect.any(String),
      }),
    );
  });

  it("hands back what was typed when it is rejected, without the acknowledgement", async () => {
    const state = await submitSetup(form({ displayName: "Ada", avatar: AVATAR }));
    expect(state).toEqual({
      status: "invalid",
      errors: { privacy: "required" },
      values: { displayName: "Ada", avatar: AVATAR },
    });
    expect(store.saveProfile).not.toHaveBeenCalled();
  });

  it("drops non-text entries from the handed-back values", async () => {
    const state = await submitSetup(
      form({ displayName: new File(["x"], "x.txt"), avatar: AVATAR, privacyAcknowledged: "on" }),
    );
    expect(state).toMatchObject({ status: "invalid", values: { avatar: AVATAR } });
    expect(state.status === "invalid" && state.values.displayName).toBeUndefined();
  });

  it("reports unavailable, not success, when storing fails", async () => {
    store.saveProfile.mockRejectedValue(new Error("down"));
    expect(await submitSetup(form(fields))).toEqual({
      status: "unavailable",
      values: { displayName: "Ada", avatar: AVATAR },
    });
  });

  it("reports unavailable when the store cannot even be built", async () => {
    createProfileStore.mockImplementation(() => {
      throw new Error("config");
    });
    expect(await submitSetup(form(fields))).toMatchObject({ status: "unavailable" });
  });

  it("ignores a member id in the form", async () => {
    await submitSetup(form({ ...fields, id: "other", userId: "other" }));
    expect(store.saveProfile.mock.calls[0][0]).toBe(ME.id);
  });
});

describe("submitSettings", () => {
  const fields = { displayName: "Ada", avatar: AVATAR, quietAstro: "on" };

  it("saves only for the verified member", async () => {
    expect(await submitSettings(form(fields))).toEqual({ status: "saved" });
    expect(store.saveProfile).toHaveBeenCalledWith(ME.id, { displayName: "Ada", avatar: AVATAR });
    expect(store.saveSettings).toHaveBeenCalledWith(ME.id, {
      weeklyEmailOptIn: false,
      quietAstro: true,
      groupComparison: false,
    });
  });

  it("rejects an avatar outside the picker and stores nothing", async () => {
    const state = await submitSettings(form({ ...fields, avatar: "astro_pose:wave" }));
    expect(state).toMatchObject({ status: "invalid", errors: { avatar: "invalid" } });
    expect(store.saveProfile).not.toHaveBeenCalled();
    expect(store.saveSettings).not.toHaveBeenCalled();
  });

  it("reports unavailable when storing fails", async () => {
    store.saveSettings.mockRejectedValue(new Error("down"));
    expect(await submitSettings(form(fields))).toMatchObject({ status: "unavailable" });
  });

  it("is unavailable for a member who has not finished setup", async () => {
    store.getSettings.mockResolvedValue(null);
    expect(await submitSettings(form(fields))).toMatchObject({ status: "unavailable" });
    expect(store.saveProfile).not.toHaveBeenCalled();
  });

  it("requires a verified member before reading anything", async () => {
    requireMember.mockRejectedValue(new Error("redirect"));
    await expect(submitSettings(form(fields))).rejects.toThrow("redirect");
    await expect(submitSetup(form(fields))).rejects.toThrow("redirect");
    expect(store.saveProfile).not.toHaveBeenCalled();
  });
});
