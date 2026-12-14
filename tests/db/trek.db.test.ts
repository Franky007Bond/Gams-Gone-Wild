import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createMember, deleteCreatedMembers, expectNoRows, expectOk } from "./helpers";
import type { TestMember } from "./helpers";

// REQ-016: the trek start date (FR-9.5 to FR-9.7, FR-10.5; SC-001, SC-003). The original value is
// restored so other tests start from the same settings row.
const admin = adminClient();
let member: TestMember;
let org: TestMember;
let original: string | null = null;

beforeAll(async () => {
  member = await createMember("trek-member");
  org = await createMember("trek-org", { organizer: true });
  const { data } = await admin.from("group_settings").select("trek_start_date").single();
  original = (data as { trek_start_date: string | null }).trek_start_date;
});

afterAll(async () => {
  await admin.from("group_settings").update({ trek_start_date: original }).eq("id", true);
  await deleteCreatedMembers();
});

describe("REQ-016 trek date policies (SC-001, SC-003)", () => {
  it("SC-001 a member cannot change the date", async () => {
    expectNoRows(
      await member.client
        .from("group_settings")
        .update({ trek_start_date: "2027-01-01" })
        .eq("id", true)
        .select("id"),
    );
    const { data } = await admin.from("group_settings").select("trek_start_date").single();
    expect((data as { trek_start_date: string | null }).trek_start_date).toBe(original);
  });

  it("AC-03 an Organizer sets and removes the date, and a member reads it without the invite code", async () => {
    expectOk(
      await org.client
        .from("group_settings")
        .update({ trek_start_date: "2027-07-23" })
        .eq("id", true)
        .select("id"),
    );
    const seen = await member.client.from("group_info").select("trek_start_date").maybeSingle();
    expect(seen.error).toBeNull();
    expect(seen.data).toEqual({ trek_start_date: "2027-07-23" });
    // The member still cannot read the settings table, so the invite code stays hidden.
    expectNoRows(await member.client.from("group_settings").select("invite_code"));

    expectOk(
      await org.client
        .from("group_settings")
        .update({ trek_start_date: null })
        .eq("id", true)
        .select("id"),
    );
    const cleared = await member.client.from("group_info").select("trek_start_date").maybeSingle();
    expect(cleared.data).toEqual({ trek_start_date: null });
  });
});
