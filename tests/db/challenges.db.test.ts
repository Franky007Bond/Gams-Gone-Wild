import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  anonymousClient,
  createMember,
  deleteCreatedMembers,
  expectError,
  expectNoRows,
  expectOk,
} from "./helpers";
import type { TestMember } from "./helpers";

// REQ-012: group challenge functions. This file leaves no challenge behind, because the
// row-level-security tests expect to start from "none active".
const admin = adminClient();
let a: TestMember;
let b: TestMember;
let org: TestMember;

const TARGET = 4242;
const start = (client: TestMember["client"], target = TARGET, metric = "ascent") =>
  client.rpc("start_group_challenge", {
    p_metric: metric,
    p_target: target,
    p_period_start: "2026-12-01",
    p_period_end: "2027-01-31",
  });

async function clear() {
  await admin.from("group_challenges").delete().eq("target", TARGET);
  await admin
    .from("group_challenges")
    .delete()
    .eq("target", TARGET + 1);
}

beforeAll(async () => {
  a = await createMember("chal-a");
  b = await createMember("chal-b");
  org = await createMember("chal-org", { organizer: true });
  await clear();
});

afterAll(async () => {
  await clear();
  await deleteCreatedMembers();
});

describe("REQ-012 start_group_challenge (FR-4.20, FR-4.23, SC-001)", () => {
  it("SC-001 a member who is not an Organizer is refused and nothing changes", async () => {
    const refused = await start(a.client);
    expectError(refused);
    // The function's own Organizer check (42501), not "function not found" or any other failure.
    expect(refused.error?.code).toBe("42501");
    expectNoRows(await admin.from("group_challenges").select("id").eq("target", TARGET));
  });

  it("SC-001 the anonymous role cannot call it", async () => {
    expectError(await start(anonymousClient()));
  });

  it("FR-4.23 an Organizer's new challenge ends the active one in the same step", async () => {
    const first = await start(org.client);
    expectOk(first);
    const second = await start(org.client, TARGET + 1);
    expectOk(second);
    const rows = await admin
      .from("group_challenges")
      .select("id, status, ended_at, created_by")
      .in("target", [TARGET, TARGET + 1]);
    const active = (rows.data ?? []).filter((r) => r.status === "active");
    expect(active).toHaveLength(1);
    expect(active[0]!.id).toBe(second.data);
    const ended = (rows.data ?? []).find((r) => r.id === first.data);
    expect(ended?.status).toBe("ended");
    expect(ended?.ended_at).not.toBeNull();
    expect(ended?.created_by).toBe(org.id);
    await clear();
  });

  it("FR-4.23 a failed start leaves the current challenge active", async () => {
    expectOk(await start(org.client));
    expectError(await start(org.client, TARGET + 1, "heart_rate"));
    const rows = await admin.from("group_challenges").select("status").eq("target", TARGET);
    expect(rows.data?.map((r) => r.status)).toEqual(["active"]);
    await clear();
  });
});

describe("REQ-012 group_challenge_progress (FR-4.21, SC-003)", () => {
  it("SC-003 every member sees the same combined totals, and only totals", async () => {
    const challenge = await start(org.client);
    expectOk(challenge);
    const day = (userId: string, date: string, minutes: number, ascent: number | null) => ({
      user_id: userId,
      activity_date: date,
      activity_type: "hiking_walking",
      duration_minutes: minutes,
      distance_km: 10,
      elevation_gain_m: ascent,
      only_totals: true,
    });
    expectOk(
      await admin.from("activities").insert([
        day(a.id, "2026-12-10", 60, 500),
        day(b.id, "2026-12-11", 30, null),
        // Outside the period: not counted.
        day(b.id, "2026-11-30", 600, 9000),
      ]),
    );

    for (const member of [a, b, org]) {
      const result = await member.client.rpc("group_challenge_progress", {
        p_challenge_id: challenge.data,
      });
      expectOk(result);
      expect(result.data).toHaveLength(1);
      const row = (result.data as Record<string, unknown>[])[0]!;
      expect(Object.keys(row).sort()).toEqual(["ascent_m", "distance_km", "minutes", "sessions"]);
      expect(Number(row.sessions)).toBe(2);
      expect(Number(row.minutes)).toBe(90);
      expect(Number(row.ascent_m)).toBe(500);
      expect(Number(row.distance_km)).toBe(20);
    }
    // The members still cannot read each other's activities.
    expectNoRows(await a.client.from("activities").select("id").eq("user_id", b.id));
    await clear();
  });

  it("SC-001 the anonymous role cannot read progress", async () => {
    expectError(
      await anonymousClient().rpc("group_challenge_progress", {
        p_challenge_id: "00000000-0000-4000-8000-000000000000",
      }),
    );
  });
});
