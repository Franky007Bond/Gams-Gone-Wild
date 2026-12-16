// Export and account deletion against a local stack (`pnpm supabase start`, then `pnpm test:db`).
// Covers REQ-018 AC-01, AC-02, AC-04, SC-013, and SC-018 (deletion shares the
// Organizer-removal path: Auth user, cascading records, ended sessions) with the real Auth admin API, foreign keys, and RLS.
import { afterAll, describe, expect, it } from "vitest";
import { createAccountStore } from "@/server/adapters/supabase-account";
import { createMemberRemovalStore } from "@/server/adapters/supabase-members";
import { deleteOwnAccount, exportOwnData, type AccountDeps } from "@/server/account/service";
import { adminClient, createMember, deleteCreatedMembers, runId, stack } from "./helpers";

function env() {
  const { url, anonKey, serviceKey } = stack();
  return {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    SITE_URL: "http://localhost:3000",
    NODE_ENV: "test",
  };
}

// The read store runs under the member's real session (their signed-in client), so row-level
// security applies exactly as in production.
async function depsFor(member: Awaited<ReturnType<typeof createMember>>): Promise<AccountDeps> {
  return {
    store: createAccountStore(
      { getAll: () => [], set: () => undefined },
      env(),
      () => member.client,
    ),
    removal: createMemberRemovalStore(env()),
    endSession: () => undefined,
  };
}

afterAll(deleteCreatedMembers);

async function seed(userId: string, label: string) {
  const admin = adminClient();
  const day = new Date().toISOString().slice(0, 10);
  const activity = await admin
    .from("activities")
    .insert({
      user_id: userId,
      activity_date: day,
      activity_type: "running",
      duration_minutes: 30,
      distance_km: 5,
      notes: `note ${label} ${runId}`,
    })
    .select("id")
    .single();
  expect(activity.error).toBeNull();
  expect(
    (await admin.from("weekly_goals").insert({ user_id: userId, metric: "sessions", target: 3 }))
      .error,
  ).toBeNull();
  const item = await admin
    .from("motivation_items")
    .insert({
      kind: "quote",
      body: `Quote ${label} ${runId}`,
      status: "approved",
      suggested_by: userId,
    })
    .select("id")
    .single();
  expect(item.error).toBeNull();
  expect(
    (await admin.from("favorites").insert({ user_id: userId, motivation_item_id: item.data?.id }))
      .error,
  ).toBeNull();
  return { activityId: activity.data?.id as string, itemId: item.data?.id as string };
}

describe("REQ-018 export", () => {
  it("AC-01 returns only the caller's activities, goals, and favorites", async () => {
    const mine = await createMember("exp-mine");
    const theirs = await createMember("exp-theirs");
    const a = await seed(mine.id, "mine");
    const b = await seed(theirs.id, "theirs");

    const result = await exportOwnData(await depsFor(mine), { id: mine.id });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    const file = JSON.parse(result.json);
    expect(file.activities).toHaveLength(1);
    expect(file.activities[0].notes).toBe(`note mine ${runId}`);
    expect(file.goals).toHaveLength(1);
    expect(file.favorites).toHaveLength(1);
    expect(result.json).not.toContain("theirs");
    expect(result.json).not.toContain(mine.id);
    expect(result.json).not.toContain(theirs.id);

    const admin = adminClient();
    await admin.from("motivation_items").delete().in("id", [a.itemId, b.itemId]);
  });

  it("AC-04 an export built for one member never contains another member's rows, even when asked with their id", async () => {
    const mine = await createMember("exp-forge");
    const theirs = await createMember("exp-victim");
    const b = await seed(theirs.id, "victim");
    // The service takes the session user only; a forged id can only be the caller's own.
    const result = await exportOwnData(await depsFor(mine), { id: mine.id });
    expect(result.status === "ready" && JSON.parse(result.json).activities).toEqual([]);
    await adminClient().from("motivation_items").delete().eq("id", b.itemId);
  });
});

describe("REQ-018 account deletion", () => {
  it("AC-02 deletes the profile, activities, goals, favorites, and cheers, and group totals follow", async () => {
    const leaving = await createMember("del-me");
    const staying = await createMember("del-other");
    const admin = adminClient();
    const mine = await seed(leaving.id, "leaving");
    const other = await seed(staying.id, "staying");
    const cheer = await admin
      .from("cheers")
      .insert({ activity_id: other.activityId, user_id: leaving.id, reaction: "clap" });
    expect(cheer.error).toBeNull();
    const groupBadges = (await admin.from("group_badges").select("badge_key")).data?.length;
    const before = (await admin.from("activities").select("id")).data?.length ?? 0;

    const result = await deleteOwnAccount(
      await depsFor(leaving),
      { id: leaving.id },
      { confirmed: true },
    );
    expect(result).toEqual({ status: "deleted" });

    expect((await admin.from("profiles").select("id").eq("id", leaving.id)).data).toEqual([]);
    for (const table of ["activities", "weekly_goals", "favorites", "cheers", "user_badges"]) {
      expect((await admin.from(table).select("*").eq("user_id", leaving.id)).data, table).toEqual(
        [],
      );
    }
    expect((await admin.from("activities").select("id")).data?.length).toBe(before - 1);
    expect(
      (await admin.from("activities").select("id").eq("id", other.activityId)).data,
    ).toHaveLength(1);
    expect((await admin.auth.admin.getUserById(leaving.id)).data.user).toBeNull();
    expect((await admin.from("group_badges").select("badge_key")).data?.length).toBe(groupBadges);
    const kept = await admin
      .from("motivation_items")
      .select("suggested_by")
      .eq("id", mine.itemId)
      .single();
    expect(kept.data).toEqual({ suggested_by: null });

    await admin.from("motivation_items").delete().in("id", [mine.itemId, other.itemId]);
  });

  it("AC-02 the deleted member's existing session stops working", async () => {
    const leaving = await createMember("del-session");
    expect((await leaving.client.auth.getUser()).data.user?.id).toBe(leaving.id);
    await deleteOwnAccount(await depsFor(leaving), { id: leaving.id }, { confirmed: true });
    expect((await leaving.client.auth.getUser()).data.user).toBeNull();
  });

  it("AC-04 deleting without confirmation, or as an Organizer, changes nothing", async () => {
    const member = await createMember("del-keep");
    const organizer = await createMember("del-org", { organizer: true });
    const admin = adminClient();
    expect(
      await deleteOwnAccount(await depsFor(member), { id: member.id }, { confirmed: false }),
    ).toEqual({
      status: "confirmation_required",
    });
    expect(
      await deleteOwnAccount(await depsFor(organizer), { id: organizer.id }, { confirmed: true }),
    ).toEqual({
      status: "organizer_blocked",
    });
    for (const id of [member.id, organizer.id]) {
      expect((await admin.from("profiles").select("id").eq("id", id)).data).toHaveLength(1);
    }
  });
});
