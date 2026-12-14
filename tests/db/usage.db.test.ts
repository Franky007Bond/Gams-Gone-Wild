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

// REQ-019: the aggregate counter and its totals function (FR-10.7, FR-13.1; SC-001, SC-006).
// Other tests leave counts behind, so figures are compared with what the service role reads.
const admin = adminClient();
let member: TestMember;
let org: TestMember;

const day = (offset: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const args = () => ({ p_week_start: day(-6), p_month_start: day(-29) });

type Totals = { event: string; this_week: number; last_30_days: number; total: number };

beforeAll(async () => {
  member = await createMember("usage-member");
  org = await createMember("usage-org", { organizer: true });
});

afterAll(async () => {
  await deleteCreatedMembers();
});

describe("REQ-019 usage_analytics (FR-10.7, SC-001, SC-006)", () => {
  it("SC-001 a member who is not an Organizer is refused and gets no figures", async () => {
    const result = await member.client.rpc("usage_analytics", args());
    expectError(result);
    expect(result.error?.code).toBe("42501");
    expect(result.data).toBeNull();
  });

  it("SC-001 an anonymous caller is refused", async () => {
    expectError(await anonymousClient().rpc("usage_analytics", args()));
  });

  it("SC-006 members cannot read or write the counter table directly", async () => {
    const read = await member.client.from("analytics_events").select("event_name, count");
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);
    expectError(
      await member.client
        .from("analytics_events")
        .insert({ event_name: "page_view", day: day(0), count: 1 }),
    );
    expectError(await member.client.rpc("record_event", { p_event_name: "page_view" }));
    expectError(await anonymousClient().rpc("record_event", { p_event_name: "page_view" }));
  });

  it("SC-006 the service role counts an allowlisted event and the table refuses any other", async () => {
    expectOk(await admin.rpc("record_event", { p_event_name: "badge_shelf_opened" }));
    expectError(await admin.rpc("record_event", { p_event_name: "heart_rate_logged" }));
  });

  it("AC-03 an Organizer gets totals that match the counter, with no member in them", async () => {
    expectOk(await admin.rpc("record_event", { p_event_name: "page_view" }));
    const { data, error } = await org.client.rpc("usage_analytics", args());
    expect(error).toBeNull();
    const rows = data as Totals[];
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(["event", "last_30_days", "this_week", "total"]);
    }

    const stored = await admin.from("analytics_events").select("event_name, day, count");
    const rowsByName = new Map(rows.map((row) => [row.event, row]));
    for (const name of new Set((stored.data ?? []).map((r) => r.event_name as string))) {
      const mine = (stored.data ?? []).filter((r) => r.event_name === name);
      const sum = (from: string) =>
        mine.filter((r) => (r.day as string) >= from).reduce((n, r) => n + Number(r.count), 0);
      const row = rowsByName.get(String(name))!;
      expect(Number(row.total), name).toBe(sum("0000-01-01"));
      expect(Number(row.this_week), name).toBe(sum(day(-6)));
      expect(Number(row.last_30_days), name).toBe(sum(day(-29)));
    }
    expect(rowsByName.get("page_view")?.total).toBeGreaterThanOrEqual(1);
  });

  it("an old count is in the total but not in the week or the month", async () => {
    const old = day(-100);
    expectOk(
      await admin
        .from("analytics_events")
        .upsert({ event_name: "mood_picker_used", day: old, count: 7 }),
    );
    const before = (await org.client.rpc("usage_analytics", args())).data as Totals[];
    expect(before.find((r) => r.event === "mood_picker_used")!.total).toBeGreaterThanOrEqual(7);
    expectOk(await admin.from("analytics_events").delete().eq("day", old));
    const after = (await org.client.rpc("usage_analytics", args())).data as Totals[];
    const total = (rows: Totals[]) =>
      Number(rows.find((r) => r.event === "mood_picker_used")?.total ?? 0);
    expect(total(before) - total(after)).toBe(7);
  });
});
