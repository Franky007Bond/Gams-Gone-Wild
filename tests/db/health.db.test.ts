import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  anonymousClient,
  createMember,
  deleteCreatedMembers,
  expectError,
  expectOk,
} from "./helpers";
import type { TestMember } from "./helpers";

// REQ-016: the group health function (FR-10.6, FR-10.7, FR-13.3; SC-001, SC-019). Other tests
// leave members behind in the same database, so the figures are compared with the totals the
// service-role client reads directly instead of with fixed numbers.
const admin = adminClient();
let member: TestMember;
let quiet: TestMember;
let org: TestMember;

const day = (offset: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const args = () => ({
  p_week_start: day(-6),
  p_week_end: day(0),
  p_inactive_since: day(-13),
});

beforeAll(async () => {
  member = await createMember("health-member");
  quiet = await createMember("health-quiet");
  org = await createMember("health-org", { organizer: true });
  expectOk(
    await admin.from("activities").insert({
      user_id: member.id,
      activity_date: day(-1),
      activity_type: "hiking_walking",
      duration_minutes: 90,
    }),
  );
  expectOk(
    await admin.from("activities").insert({
      user_id: quiet.id,
      activity_date: day(-30),
      activity_type: "running",
      duration_minutes: 30,
    }),
  );
});

afterAll(async () => {
  await deleteCreatedMembers();
});

describe("REQ-016 group_health (FR-10.6, FR-10.7, SC-001, SC-019)", () => {
  it("SC-001 a member who is not an Organizer is refused and gets no figures", async () => {
    const result = await member.client.rpc("group_health", args());
    expectError(result);
    // The function's own refusal (insufficient privilege), not "function not found".
    expect(result.error?.code).toBe("42501");
    expect(result.data).toBeNull();
  });

  it("SC-001 an anonymous caller is refused", async () => {
    expectError(await anonymousClient().rpc("group_health", args()));
  });

  it("AC-04 an Organizer gets whole-group numbers that match the data, with no member in them", async () => {
    const { data, error } = await org.client.rpc("group_health", args());
    expect(error).toBeNull();
    const row = (data as Record<string, unknown>[])[0]!;
    expect(Object.keys(row).sort()).toEqual([
      "active_this_week",
      "inactive",
      "members",
      "minutes_this_week",
      "minutes_total",
      "sessions_this_week",
      "sessions_total",
    ]);

    const profiles = await admin.from("profiles").select("id", { count: "exact", head: true });
    const activities = await admin.from("activities").select("duration_minutes");
    expect(Number(row.members)).toBe(profiles.count);
    expect(Number(row.sessions_total)).toBe((activities.data ?? []).length);
    expect(Number(row.minutes_total)).toBe(
      (activities.data ?? []).reduce((sum, a) => sum + Number(a.duration_minutes), 0),
    );
    // The member's session from yesterday counts this week; the quiet member's does not.
    expect(Number(row.sessions_this_week)).toBeGreaterThanOrEqual(1);
    expect(Number(row.active_this_week)).toBeGreaterThanOrEqual(1);
    // The quiet member has had no session for more than 14 days, so at least one is inactive.
    expect(Number(row.inactive)).toBeGreaterThanOrEqual(1);
  });

  it("FR-13.3 a session exactly 14 days ago counts as inactive and one 13 days ago does not", async () => {
    const edge = await createMember("health-edge");
    expectOk(
      await admin.from("activities").insert({
        user_id: edge.id,
        activity_date: day(-13),
        activity_type: "cycling",
        duration_minutes: 20,
      }),
    );
    const before = await org.client.rpc("group_health", args());
    expectOk(
      await admin
        .from("activities")
        .update({ activity_date: day(-14) })
        .eq("user_id", edge.id),
    );
    const after = await org.client.rpc("group_health", args());
    const inactive = (result: typeof before) =>
      Number((result.data as Record<string, unknown>[])[0]!.inactive);
    expect(inactive(after)).toBe(inactive(before) + 1);
  });
});
