import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  anonymousClient,
  createMember,
  deleteCreatedMembers,
  expectError,
  expectNoRows,
  expectOk,
  runId,
} from "./helpers";
import type { TestMember } from "./helpers";

const admin = adminClient();
let a: TestMember;
let b: TestMember;
let org: TestMember;

const TABLES = [
  "group_settings",
  "organizers",
  "profiles",
  "member_settings",
  "activities",
  "cheers",
  "weekly_goals",
  "group_challenges",
  "badge_catalogue",
  "user_badges",
  "group_badges",
  "motivation_items",
  "favorites",
  "resources",
  "content_flags",
  "astro_lines",
  "analytics_events",
  "recap_sent",
];
const VIEWS = ["group_info", "feed_activities", "group_totals"];

const activity = (userId: string, extra: Record<string, unknown> = {}) => ({
  user_id: userId,
  activity_date: "2026-12-10",
  activity_type: "running",
  duration_minutes: 40,
  distance_km: 6.5,
  elevation_gain_m: 50,
  effort: 7,
  notes: `note-${runId}`,
  ...extra,
});

beforeAll(async () => {
  a = await createMember("member-a");
  b = await createMember("member-b");
  org = await createMember("organizer", { organizer: true });
});

afterAll(async () => {
  await admin.from("badge_catalogue").delete().like("key", `test-${runId}%`);
  await admin.from("resources").delete().like("title", `rls-${runId}%`);
  await admin.from("motivation_items").delete().like("body", `rls-${runId}%`);
  await admin.from("group_challenges").delete().eq("metric", "ascent").eq("target", 123456);
  await deleteCreatedMembers();
});

describe("AC-01 fresh migrations create every entity", () => {
  it("AC-01 every required table and view exists", async () => {
    for (const name of [...TABLES, ...VIEWS]) {
      const result = await admin.from(name).select("*", { head: true, count: "exact" });
      expect(result.error, `${name}: ${JSON.stringify(result.error)}`).toBeNull();
    }
  });
});

describe("SC-001 unauthenticated callers", () => {
  it("SC-001 anonymous clients can read nothing and write nothing", async () => {
    const anon = anonymousClient();
    for (const name of [...TABLES, ...VIEWS]) expectNoRows(await anon.from(name).select("*"));
    expectError(
      await anon
        .from("profiles")
        .insert({ id: a.id, display_name: "x", avatar_kind: "emoji", avatar_value: "x" }),
    );
    expectError(await anon.from("activities").insert(activity(a.id)));
  });
});

describe("SC-001 group settings and roles", () => {
  it("SC-001 members cannot read the invite code or change group settings; Organizers can", async () => {
    expectNoRows(await a.client.from("group_settings").select("invite_code"));
    expectNoRows(
      await a.client
        .from("group_settings")
        .update({ invite_code: "hacked-code" })
        .eq("id", true)
        .select(),
    );
    const orgRead = await org.client.from("group_settings").select("invite_code");
    expectOk(orgRead);
    expect((orgRead.data as { invite_code: string }[])[0]?.invite_code).not.toBe("hacked-code");
  });

  it("SC-001 members read the trek date through group_info and nothing else", async () => {
    const result = await a.client.from("group_info").select("*");
    expectOk(result);
    const rows = result.data as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!)).toEqual(["trek_start_date"]);
  });

  it("SC-001 a member cannot grant themselves the Organizer role", async () => {
    expectError(await a.client.from("organizers").insert({ user_id: a.id }));
    expectNoRows(await a.client.from("organizers").select("*").eq("user_id", org.id));
  });
});

describe("SC-001 profiles and settings", () => {
  it("SC-001 members read all profiles but change only their own", async () => {
    const all = await a.client.from("profiles").select("id");
    expectOk(all);
    expect((all.data as unknown[]).length).toBeGreaterThanOrEqual(3);
    expectOk(await a.client.from("profiles").update({ display_name: "A renamed" }).eq("id", a.id));
    expectNoRows(
      await a.client.from("profiles").update({ display_name: "hijack" }).eq("id", b.id).select(),
    );
    expectError(
      await a.client
        .from("profiles")
        .insert({ id: b.id, display_name: "x", avatar_kind: "emoji", avatar_value: "x" }),
    );
  });

  it("SC-001 member settings are private to their owner", async () => {
    expectOk(
      await a.client.from("member_settings").insert({ user_id: a.id, weekly_email_opt_in: true }),
    );
    expectNoRows(await b.client.from("member_settings").select("*").eq("user_id", a.id));
    expectNoRows(await org.client.from("member_settings").select("*").eq("user_id", a.id));
    expectError(await b.client.from("member_settings").insert({ user_id: a.id }));
  });
});

describe("SC-001 activities (FR-2.13, FR-6.7, FR-6.8)", () => {
  let plainId: string;
  let privateId: string;

  it("SC-001 a member saves their own activities but never one for someone else", async () => {
    const plain = await a.client.from("activities").insert(activity(a.id)).select("id").single();
    expectOk(plain);
    plainId = (plain.data as { id: string }).id;
    const hidden = await a.client
      .from("activities")
      .insert(activity(a.id, { only_totals: true, notes: `secret-${runId}` }))
      .select("id")
      .single();
    expectOk(hidden);
    privateId = (hidden.data as { id: string }).id;
    expectError(await a.client.from("activities").insert(activity(b.id)));
  });

  it("SC-001 effort outside 1-10 and negative values are rejected", async () => {
    expectError(await a.client.from("activities").insert(activity(a.id, { effort: 11 })));
    expectError(await a.client.from("activities").insert(activity(a.id, { effort: 0 })));
    expectError(await a.client.from("activities").insert(activity(a.id, { duration_minutes: 0 })));
    expectError(await a.client.from("activities").insert(activity(a.id, { distance_km: -1 })));
    expectError(
      await a.client.from("activities").insert(activity(a.id, { activity_type: "swimming" })),
    );
  });

  it("SC-001 other members and Organizers cannot read, edit, or delete another member's activity", async () => {
    for (const other of [b, org]) {
      expectNoRows(await other.client.from("activities").select("*").eq("id", plainId));
      expectNoRows(
        await other.client
          .from("activities")
          .update({ notes: "hijack" })
          .eq("id", plainId)
          .select(),
      );
      expectNoRows(await other.client.from("activities").delete().eq("id", plainId).select());
    }
    const own = await a.client.from("activities").select("notes").eq("id", plainId).single();
    expect((own.data as { notes: string }).notes).toBe(`note-${runId}`);
  });

  it("AC-03 the feed shows other members' only-totals activities as numbers only, without effort", async () => {
    const seen = await b.client.from("feed_activities").select("*").in("id", [plainId, privateId]);
    expectOk(seen);
    const rows = Object.fromEntries(
      (seen.data as Record<string, unknown>[]).map((r) => [r.id as string, r]),
    );

    expect(rows[plainId]?.activity_type).toBe("running");
    expect(rows[plainId]?.notes).toBe(`note-${runId}`);
    expect(rows[privateId]?.activity_type).toBeNull();
    expect(rows[privateId]?.notes).toBeNull();
    expect(rows[privateId]?.duration_minutes).toBe(40);
    expect(Object.keys(rows[privateId]!).sort()).toEqual(
      [
        "activity_date",
        "activity_type",
        "created_at",
        "distance_km",
        "duration_minutes",
        "elevation_gain_m",
        "id",
        "imported",
        "notes",
        "user_id",
      ].sort(),
    );
    expect(JSON.stringify(seen.data)).not.toContain(`secret-${runId}`);
  });

  it("AC-03 the owner sees their own only-totals activity unmasked in the feed", async () => {
    const own = await a.client.from("feed_activities").select("notes").eq("id", privateId).single();
    expect((own.data as { notes: string }).notes).toBe(`secret-${runId}`);
  });

  it("AC-03 group totals count only-totals activities too (FR-6.8)", async () => {
    const totals = await b.client.from("group_totals").select("*").single();
    expectOk(totals);
    expect(Number((totals.data as { sessions: number }).sessions)).toBeGreaterThanOrEqual(2);
  });

  it("SC-001 cheers: only on another member's activity, one per member, own to change", async () => {
    expectError(
      await a.client
        .from("cheers")
        .insert({ activity_id: plainId, user_id: a.id, reaction: "clap" }),
    );
    expectError(
      await b.client
        .from("cheers")
        .insert({ activity_id: plainId, user_id: a.id, reaction: "clap" }),
    );
    expectOk(
      await b.client
        .from("cheers")
        .insert({ activity_id: plainId, user_id: b.id, reaction: "clap" }),
    );
    expectError(
      await b.client
        .from("cheers")
        .insert({ activity_id: plainId, user_id: b.id, reaction: "wow" }),
    );
    expectOk(
      await b.client
        .from("cheers")
        .update({ reaction: "wow" })
        .eq("activity_id", plainId)
        .eq("user_id", b.id),
    );
    expectNoRows(await a.client.from("cheers").delete().eq("user_id", b.id).select());
    expectNoRows(
      await a.client.from("cheers").update({ reaction: "x" }).eq("user_id", b.id).select(),
    );
  });
});

describe("SC-001 goals and challenges", () => {
  it("SC-001 weekly goals are private to their owner", async () => {
    expectOk(
      await a.client.from("weekly_goals").insert({ user_id: a.id, metric: "sessions", target: 3 }),
    );
    expectNoRows(await b.client.from("weekly_goals").select("*").eq("user_id", a.id));
    expectError(
      await b.client.from("weekly_goals").insert({ user_id: a.id, metric: "hours", target: 2 }),
    );
    expectError(
      await a.client.from("weekly_goals").insert({ user_id: a.id, metric: "hours", target: 0 }),
    );
  });

  it("REQ-011 another member cannot change, pause, or remove a goal, or touch its milestone", async () => {
    expectNoRows(
      await b.client
        .from("weekly_goals")
        .update({ paused: true, target: 99, milestone_week: "2026-12-14", milestone_level: 3 })
        .eq("user_id", a.id)
        .select(),
    );
    expectNoRows(await b.client.from("weekly_goals").delete().eq("user_id", a.id).select());
    const own = await a.client.from("weekly_goals").select("paused, target").eq("user_id", a.id);
    expect(own.data?.[0]).toMatchObject({ paused: false });
  });

  it("REQ-011 milestone levels outside 0-3 are refused, and a goal has one row per metric", async () => {
    expectError(
      await a.client
        .from("weekly_goals")
        .update({ milestone_level: 4 })
        .eq("user_id", a.id)
        .select(),
    );
    expectError(
      await a.client.from("weekly_goals").insert({ user_id: a.id, metric: "sessions", target: 5 }),
    );
  });

  it("SC-001 only Organizers manage challenges, and only one can be active (FR-4.20)", async () => {
    const challenge = {
      metric: "ascent",
      target: 123456,
      period_start: "2026-12-01",
      period_end: "2027-01-31",
    };
    expectError(await a.client.from("group_challenges").insert(challenge));
    const first = await org.client.from("group_challenges").insert(challenge).select("id").single();
    expectOk(first);
    expectError(await org.client.from("group_challenges").insert(challenge));
    expectNoRows(
      await a.client
        .from("group_challenges")
        .update({ status: "ended" })
        .eq("status", "active")
        .select(),
    );
    expectOk(
      await org.client
        .from("group_challenges")
        .update({ status: "ended", ended_at: new Date().toISOString() })
        .eq("id", (first.data as { id: string }).id),
    );
    expectOk(await a.client.from("group_challenges").select("*"));
  });
});

describe("SC-016 runtime content writes", () => {
  it("SC-016 members cannot write the badge catalogue; Organizers can, with in-range values only", async () => {
    const entry = (key: string, threshold: number) => ({
      key,
      family: "climbing",
      name: key,
      description: "d",
      criterion: "ascent_total",
      threshold,
    });
    expectError(await a.client.from("badge_catalogue").insert(entry(`test-${runId}-m`, 500)));
    expectError(await org.client.from("badge_catalogue").insert(entry(`test-${runId}-zero`, 0)));
    expectError(await org.client.from("badge_catalogue").insert(entry(`test-${runId}-neg`, -5)));
    expectOk(await org.client.from("badge_catalogue").insert(entry(`test-${runId}-ok`, 500)));
    expectNoRows(
      await a.client
        .from("badge_catalogue")
        .update({ name: "x" })
        .eq("key", `test-${runId}-ok`)
        .select(),
    );
  });

  it("SC-016 members cannot award themselves badges", async () => {
    expectError(
      await a.client.from("user_badges").insert({ user_id: a.id, badge_key: `test-${runId}-ok` }),
    );
    expectError(await a.client.from("group_badges").insert({ badge_key: `test-${runId}-ok` }));
  });

  it("SC-016 member suggestions stay pending and hidden until an Organizer approves them", async () => {
    const quote = { kind: "quote", body: `rls-${runId} quote`, attribution: "Someone" };
    expectError(
      await a.client
        .from("motivation_items")
        .insert({ ...quote, status: "approved", suggested_by: a.id }),
    );
    expectError(
      await a.client
        .from("motivation_items")
        .insert({ ...quote, kind: "pep_talk", status: "pending", suggested_by: a.id }),
    );
    expectError(
      await a.client
        .from("motivation_items")
        .insert({ ...quote, status: "pending", suggested_by: b.id }),
    );
    const made = await a.client
      .from("motivation_items")
      .insert({ ...quote, status: "pending", suggested_by: a.id })
      .select("id")
      .single();
    expectOk(made);
    const id = (made.data as { id: string }).id;

    expectNoRows(await b.client.from("motivation_items").select("*").eq("id", id));
    expectOk(await a.client.from("motivation_items").select("*").eq("id", id).single());
    expectNoRows(
      await a.client.from("motivation_items").update({ status: "approved" }).eq("id", id).select(),
    );
    expectError(await b.client.from("favorites").insert({ user_id: b.id, motivation_item_id: id }));

    expectOk(
      await org.client
        .from("motivation_items")
        .update({ status: "approved", approved_at: new Date().toISOString() })
        .eq("id", id),
    );
    expectOk(await b.client.from("motivation_items").select("*").eq("id", id).single());
    expectOk(await b.client.from("favorites").insert({ user_id: b.id, motivation_item_id: id }));
    expectNoRows(await a.client.from("favorites").select("*").eq("user_id", b.id));
  });

  it("SC-016 resource suggestions and broken-link flags follow the same rules", async () => {
    const base = {
      category: "gear",
      title: `rls-${runId} boots`,
      url: "https://example.org/boots",
    };
    expectError(
      await a.client.from("resources").insert({ ...base, status: "approved", suggested_by: a.id }),
    );
    expectError(
      await a.client
        .from("resources")
        .insert({ ...base, url: "javascript:alert(1)", status: "pending", suggested_by: a.id }),
    );
    expectOk(
      await a.client.from("resources").insert({ ...base, status: "pending", suggested_by: a.id }),
    );
    expectNoRows(await b.client.from("resources").select("*").eq("title", base.title));

    const live = await admin
      .from("resources")
      .insert({ ...base, title: `rls-${runId} live`, status: "approved" })
      .select("id")
      .single();
    expectOk(live);
    const resourceId = (live.data as { id: string }).id;
    expectOk(
      await b.client
        .from("content_flags")
        .insert({ resource_id: resourceId, source: "member_report", reported_by: b.id }),
    );
    expectError(
      await b.client
        .from("content_flags")
        .insert({ resource_id: resourceId, source: "system_detected" }),
    );
    expectNoRows(await b.client.from("content_flags").select("*"));
    const flags = await org.client.from("content_flags").select("*").eq("resource_id", resourceId);
    expectOk(flags);
    expect((flags.data as unknown[]).length).toBe(1);
  });

  it("SC-016 members cannot write Astro lines", async () => {
    expectError(await a.client.from("astro_lines").insert({ situation: "home", body: "hi" }));
    expectOk(await a.client.from("astro_lines").select("*"));
  });
});

describe("AC-04 analytics counter (SC-006)", () => {
  const count = async (name: string) => {
    const r = await admin.from("analytics_events").select("count").eq("event_name", name);
    const rows = r.data as { count: number }[];
    return rows.reduce((sum, row) => sum + Number(row.count), 0);
  };

  it("AC-04 the server counts an allowlisted event by name and day only", async () => {
    const before = await count("badge_shelf_opened");
    expectOk(await admin.rpc("record_event", { p_event_name: "badge_shelf_opened" }));
    expectOk(await admin.rpc("record_event", { p_event_name: "badge_shelf_opened" }));
    expect(await count("badge_shelf_opened")).toBe(before + 2);
    const rows = await admin
      .from("analytics_events")
      .select("*")
      .eq("event_name", "badge_shelf_opened");
    expect(Object.keys((rows.data as object[])[0]!).sort()).toEqual(["count", "day", "event_name"]);
  });

  it("AC-04 events off the allowlist are rejected", async () => {
    expectError(await admin.rpc("record_event", { p_event_name: "viewed_profile_of_sam" }));
  });

  it("AC-04 members cannot count, write, or read events; Organizers read aggregates", async () => {
    expectError(await a.client.rpc("record_event", { p_event_name: "page_view" }));
    expectError(
      await a.client
        .from("analytics_events")
        .insert({ event_name: "page_view", day: "2026-12-10", count: 1 }),
    );
    expectNoRows(await a.client.from("analytics_events").select("*"));
    expectError(await anonymousClient().rpc("record_event", { p_event_name: "page_view" }));
    const read = await org.client.from("analytics_events").select("*");
    expectOk(read);
    expect((read.data as unknown[]).length).toBeGreaterThan(0);
    expectNoRows(
      await org.client
        .from("analytics_events")
        .update({ count: 0 })
        .eq("event_name", "page_view")
        .select(),
    );
  });

  it("SC-014 the recap sent record is server-only", async () => {
    expectOk(
      await admin.from("recap_sent").upsert({ user_id: a.id, iso_year: 2026, iso_week: 50 }),
    );
    expectNoRows(await a.client.from("recap_sent").select("*"));
    expectNoRows(await org.client.from("recap_sent").select("*"));
    expectError(
      await a.client.from("recap_sent").insert({ user_id: a.id, iso_year: 2026, iso_week: 51 }),
    );
  });
});

describe("SC-018 member removal", () => {
  it("SC-018 deleting a member removes their records, keeps group badges, and unattributes approved suggestions", async () => {
    const c = await createMember("member-c");
    const key = `test-${runId}-group`;
    await admin.from("badge_catalogue").insert({
      key,
      family: "group",
      name: key,
      description: "d",
      criterion: "group_ascent",
      threshold: 1,
    });
    expectOk(await admin.from("group_badges").insert({ badge_key: key }));

    const owned = await c.client.from("activities").insert(activity(c.id)).select("id").single();
    expectOk(owned);
    expectOk(
      await c.client.from("weekly_goals").insert({ user_id: c.id, metric: "hours", target: 2 }),
    );
    expectOk(await b.client.from("activities").insert(activity(b.id)).select("id").single());
    const bActivity = await b.client
      .from("activities")
      .select("id")
      .eq("user_id", b.id)
      .limit(1)
      .single();
    expectOk(
      await c.client.from("cheers").insert({
        activity_id: (bActivity.data as { id: string }).id,
        user_id: c.id,
        reaction: "clap",
      }),
    );
    const suggestion = await admin
      .from("motivation_items")
      .insert({ kind: "quote", body: `rls-${runId} kept`, status: "approved", suggested_by: c.id })
      .select("id")
      .single();
    expectOk(suggestion);

    // group_totals needs a signed-in member (the service role has no auth.uid()).
    const totalsBefore = await b.client.from("group_totals").select("sessions").single();
    expectOk(totalsBefore);
    expect(await admin.auth.admin.deleteUser(c.id)).toMatchObject({ error: null });

    for (const table of ["profiles", "weekly_goals", "cheers", "favorites", "member_settings"]) {
      const column = table === "profiles" ? "id" : "user_id";
      const left = await admin.from(table).select("*").eq(column, c.id);
      expect((left.data as unknown[]).length, `${table} rows remain`).toBe(0);
    }
    const activities = await admin.from("activities").select("id").eq("user_id", c.id);
    expect((activities.data as unknown[]).length).toBe(0);
    // Group totals drop by exactly the removed member's one activity.
    const totalsAfter = await b.client.from("group_totals").select("sessions").single();
    expect(Number((totalsAfter.data as { sessions: number }).sessions)).toBe(
      Number((totalsBefore.data as { sessions: number }).sessions) - 1,
    );

    const kept = await admin
      .from("motivation_items")
      .select("suggested_by,status")
      .eq("id", (suggestion.data as { id: string }).id)
      .single();
    expect(kept.data).toEqual({ suggested_by: null, status: "approved" });
    const badge = await admin.from("group_badges").select("badge_key").eq("badge_key", key);
    expect((badge.data as unknown[]).length).toBe(1);

    // The removed member's session no longer validates against Auth.
    expect((await c.client.auth.getUser()).error).not.toBeNull();
    await admin.from("group_badges").delete().eq("badge_key", key);
  });
});
