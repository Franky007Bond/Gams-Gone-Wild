import { describe, expect, it } from "vitest";
import {
  toFeedActivityView,
  toGroupTotalsView,
  toMemberProfileView,
  toMemberSettingsView,
  toOwnActivityView,
} from "@/domain/mappers";
import { buildMemberExport } from "@/domain/account";
import { readMemberAdmin } from "@/server/members/service";
import { findSensitive } from "./security/leaks";

// REQ-024 AC-03 (SC-003, SC-011): what reaches the browser is the named view fields and nothing
// else. Each input below is a persisted row that carries extra private data, the way a table or a
// future column would; the output must hold none of it.

const MEMBER = "11111111-1111-4111-8111-111111111111";
// Secret-shaped test values are assembled at run time, so no literal in the repository looks like
// a real credential to the secret scan (gitleaks).
const fake = (...parts: string[]) => parts.join("");
const EXTRA = {
  email: "member@example.com",
  access_token: fake("eyJ", "hbGciOiJIUzI1", ".", "eyJ", "zdWIiOiJ0ZXN0", ".", "c2ln", "bmF0dXJl"),
  refresh_token: "refresh-me",
  session: { user: { email: "member@example.com" } },
  invite_code: "TREK-2027",
  raw_gps: [[46.5, 11.8]],
  heart_rate: [140, 150],
  onClick: "alert(1)",
  dangerouslySetInnerHTML: { __html: "<img src=x onerror=alert(1)>" },
  href: "javascript:alert(1)",
};

describe("AC-03 the leak scanner finds what it is meant to find", () => {
  it("AC-03 flags sensitive keys, secret-looking values, and nested objects", () => {
    expect(findSensitive({ ok: 1, nested: [{ ...EXTRA }] }).length).toBeGreaterThan(6);
    expect(findSensitive({ note: "mail me at a@b.co" })).toEqual(["$.note: email address"]);
    expect(findSensitive({ auth: fake("Bear", "er abcdefghijklmnop") })).toEqual([
      "$.auth: Bearer value",
    ]);
    expect(findSensitive({ key: fake("-----BEGIN ", "PRIVATE KEY-----") })).toEqual([
      "$.key: private key",
    ]);
    expect(findSensitive({ k: fake("sb_se", "cret_abcdefghijkl") })).toEqual(["$.k: Supabase key"]);
  });

  it("AC-03 passes ordinary view data, including a training 'sessions' count", () => {
    expect(
      findSensitive({ sessions: 3, displayName: "Alex", avatar: { kind: "emoji", value: "x" } }),
    ).toEqual([]);
  });
});

describe("AC-03 views copy named fields only", () => {
  const activity = {
    id: "a1",
    user_id: MEMBER,
    activity_date: "2027-01-05",
    activity_type: "hike",
    duration_minutes: 90,
    distance_km: 8,
    elevation_gain_m: 600,
    effort: 6,
    notes: "steady",
    imported: false,
    only_totals: false,
    ...EXTRA,
  };

  it("AC-03 own activity view", () => {
    const view = toOwnActivityView(activity as never);
    expect(Object.keys(view).sort()).toEqual(
      [
        "id",
        "date",
        "type",
        "durationMinutes",
        "distanceKm",
        "elevationGainM",
        "effort",
        "effortForLoad",
        "effortEstimated",
        "notes",
        "imported",
        "onlyTotals",
      ].sort(),
    );
    expect(findSensitive(view)).toEqual([]);
  });

  it("AC-03 feed activity view: no effort, no extra columns, only-totals stays hidden", () => {
    const row = { ...activity, activity_type: null, notes: null };
    const view = toFeedActivityView(row as never, "someone-else");
    expect(Object.keys(view).sort()).toEqual(
      [
        "id",
        "memberId",
        "date",
        "durationMinutes",
        "distanceKm",
        "elevationGainM",
        "imported",
        "type",
        "notes",
        "numbersOnly",
      ].sort(),
    );
    expect(view).toMatchObject({ type: null, notes: null, numbersOnly: true });
    expect(findSensitive(view)).toEqual([]);
  });

  it("AC-03 profile, settings, and group totals views", () => {
    const profile = toMemberProfileView({
      id: MEMBER,
      display_name: "Alex",
      avatar_kind: "emoji",
      avatar_value: "x",
      ...EXTRA,
    } as never);
    expect(Object.keys(profile).sort()).toEqual(["avatar", "displayName", "id"]);
    expect(Object.keys(profile.avatar).sort()).toEqual(["kind", "value"]);

    const settings = toMemberSettingsView({
      privacy_acknowledged_at: "2027-01-01",
      weekly_email_opt_in: true,
      quiet_astro: false,
      group_comparison: true,
      ...EXTRA,
    } as never);
    expect(Object.keys(settings).sort()).toEqual([
      "groupComparison",
      "privacyAcknowledged",
      "quietAstro",
      "weeklyEmailOptIn",
    ]);

    const totals = toGroupTotalsView({
      sessions: "4",
      total_minutes: "300",
      total_ascent_m: "1200",
      total_distance_km: "40",
      ...EXTRA,
    } as never);
    expect(Object.keys(totals).sort()).toEqual([
      "sessions",
      "totalAscentM",
      "totalDistanceKm",
      "totalMinutes",
    ]);
    for (const view of [profile, settings, totals]) expect(findSensitive(view)).toEqual([]);
  });

  it("AC-03 the Organizer's member list carries named fields only, even if the store returns more", async () => {
    const row = {
      id: MEMBER,
      displayName: "Alex",
      avatar: { kind: "emoji", value: "x", ...EXTRA },
      joinedAt: "2027-01-01",
      isOrganizer: false,
      ...EXTRA,
    };
    const result = await readMemberAdmin(
      {
        store: {
          isOrganizer: async () => true,
          getInvite: async () => ({ code: "TREK-2027", updatedAt: "2027-01-01" }),
          setInviteCode: async () => undefined,
          listMembers: async () => [row] as never,
        },
        removal: { deleteMember: async () => false },
      },
      { id: MEMBER } as never,
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(Object.keys(result.view).sort()).toEqual([
      "inviteCode",
      "inviteCodeUpdatedAt",
      "members",
    ]);
    const [member] = result.view.members;
    expect(Object.keys(member ?? {}).sort()).toEqual(
      ["avatar", "displayName", "id", "isOrganizer", "isYou", "joinedAt"].sort(),
    );
    expect(Object.keys(member?.avatar ?? {}).sort()).toEqual(["kind", "value"]);
    // The invite code is the one deliberate secret: the Organizer hands it out (FR-1.5).
    expect(findSensitive(result.view.members)).toEqual([]);
  });

  it("AC-03 REQ-018 the export file holds the named fields and none of the extra private data", () => {
    const file = buildMemberExport(
      {
        activities: [
          {
            ...EXTRA,
            activity_date: "2026-12-10",
            activity_type: "running",
            duration_minutes: 30,
            distance_km: 5,
            elevation_gain_m: null,
            effort: null,
            notes: null,
            imported: false,
            only_totals: false,
            created_at: "2026-12-10T08:00:00Z",
          },
        ],
        goals: [{ ...EXTRA, metric: "hours", target: 4, paused: false, created_at: "2026-12-01" }],
        favorites: [
          {
            ...EXTRA,
            saved_at: "2026-12-02",
            kind: "quote",
            body: "Go",
            attribution: null,
            video_url: null,
          },
        ],
      },
      new Date("2026-12-16T10:00:00Z"),
    );
    expect(Object.keys(file).sort()).toEqual([
      "activities",
      "exportedAt",
      "favorites",
      "formatVersion",
      "goals",
    ]);
    expect(Object.keys(file.activities[0] ?? {}).sort()).toEqual(
      [
        "createdAt",
        "date",
        "distanceKm",
        "durationMinutes",
        "effort",
        "elevationGainM",
        "imported",
        "notes",
        "onlyTotals",
        "type",
      ].sort(),
    );
    expect(Object.keys(file.goals[0] ?? {}).sort()).toEqual([
      "createdAt",
      "metric",
      "paused",
      "target",
    ]);
    expect(Object.keys(file.favorites[0] ?? {}).sort()).toEqual(
      ["attribution", "kind", "savedAt", "text", "videoUrl"].sort(),
    );
    expect(findSensitive(file)).toEqual([]);
  });
});
