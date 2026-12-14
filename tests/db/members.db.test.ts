// Member administration against a local stack (`pnpm supabase start`, then `pnpm test:db`).
// Covers REQ-005 AC-01..AC-04 and SC-018 with the real Auth admin API, foreign keys, and RLS.
import { afterAll, describe, expect, it } from "vitest";
import { createAccessPort, type CookieStore } from "@/server/adapters/supabase-access";
import { createMemberRemovalStore } from "@/server/adapters/supabase-members";
import { requestJoin } from "@/server/access/service";
import { readMemberAdmin, regenerateInviteCode, removeMember } from "@/server/members/service";
import {
  adminClient,
  createMember,
  deleteCreatedMembers,
  expectNoRows,
  runId,
  stack,
} from "./helpers";

const jar: CookieStore = { getAll: () => [], set: () => undefined };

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

// The service is driven with the real removal store, and a read store whose "session" is the
// service-role view of the same tables, so the Organizer check reads the real organizers table.
function deps() {
  const removal = createMemberRemovalStore(env());
  const admin = adminClient();
  return {
    removal,
    store: {
      async isOrganizer(userId: string) {
        const { data } = await admin.from("organizers").select("user_id").eq("user_id", userId);
        return (data ?? []).length > 0;
      },
      async getInvite() {
        const { data } = await admin.from("group_settings").select("*").single();
        return {
          code: data.invite_code as string,
          updatedAt: data.invite_code_updated_at as string,
        };
      },
      async setInviteCode(code: string) {
        await admin.from("group_settings").update({ invite_code: code }).eq("id", true);
      },
      async listMembers() {
        const [p, o] = await Promise.all([
          admin.from("profiles").select("*"),
          admin.from("organizers").select("user_id"),
        ]);
        const orgs = new Set((o.data ?? []).map((r) => r.user_id as string));
        return (p.data ?? []).map((r) => ({
          id: r.id as string,
          displayName: r.display_name as string,
          avatar: { kind: r.avatar_kind as "emoji", value: r.avatar_value as string },
          joinedAt: r.created_at as string,
          isOrganizer: orgs.has(r.id as string),
        }));
      },
    },
  };
}

afterAll(async () => {
  await deleteCreatedMembers();
  const admin = adminClient();
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users.filter((x) => x.email?.startsWith(`rejoin-${runId}`))) {
    await admin.auth.admin.deleteUser(u.id);
  }
});

describe("REQ-005 member administration", () => {
  it("AC-01 regenerating the code changes future joins and leaves registered members unaffected", async () => {
    const organizer = await createMember("org", { organizer: true });
    const member = await createMember("keep");
    const before = (await adminClient().from("group_settings").select("invite_code").single()).data
      ?.invite_code;
    const d = deps();
    const result = await regenerateInviteCode(d, { id: organizer.id });
    expect(result.status).toBe("done");
    const access = createAccessPort(jar, env());
    expect(
      await requestJoin(access, { email: `rejoin-${runId}-a@example.test`, inviteCode: before }),
    ).toBe("invalid_invite");
    const fresh = (await adminClient().from("group_settings").select("invite_code").single()).data
      ?.invite_code;
    expect(fresh).not.toBe(before);
    const stillThere = await adminClient().from("profiles").select("id").eq("id", member.id);
    expect(stillThere.data).toHaveLength(1);
  });

  it("AC-01 the invite code is hidden from a Member by row-level security", async () => {
    const member = await createMember("nocode");
    expectNoRows(await member.client.from("group_settings").select("invite_code"));
    expectNoRows(
      await member.client
        .from("group_settings")
        .update({ invite_code: "hijack" })
        .eq("id", true)
        .select(),
    );
  });

  it("AC-02 removal deletes the member's data and Auth user, keeps group badges, strips attribution", async () => {
    const organizer = await createMember("org2", { organizer: true });
    const target = await createMember("gone");
    const admin = adminClient();
    const day = new Date().toISOString().slice(0, 10);

    const activity = await admin
      .from("activities")
      .insert({
        user_id: target.id,
        activity_date: day,
        activity_type: "running",
        duration_minutes: 30,
      })
      .select("id")
      .single();
    const goal = await admin
      .from("weekly_goals")
      .insert({ user_id: target.id, metric: "sessions", target: 3 });
    expect(goal.error).toBeNull();
    const suggestion = await admin
      .from("motivation_items")
      .insert({
        kind: "quote",
        body: `Keep going ${runId}`,
        status: "approved",
        suggested_by: target.id,
      })
      .select("id")
      .single();
    expect(suggestion.error).toBeNull();
    const fav = await admin
      .from("favorites")
      .insert({ user_id: target.id, motivation_item_id: suggestion.data?.id });
    expect(fav.error).toBeNull();
    const cheer = await admin
      .from("cheers")
      .insert({ activity_id: activity.data?.id, user_id: target.id, reaction: "clap" });
    expect(cheer.error).toBeNull();
    const groupBadgesBefore = (await admin.from("group_badges").select("badge_key")).data?.length;

    const result = await removeMember(
      deps(),
      { id: organizer.id },
      { id: target.id, confirmed: true },
    );
    expect(result).toEqual({ status: "removed" });

    for (const table of ["profiles", "member_settings"]) {
      const col = table === "profiles" ? "id" : "user_id";
      expect((await admin.from(table).select("*").eq(col, target.id)).data).toEqual([]);
    }
    for (const table of ["activities", "weekly_goals", "favorites", "cheers", "user_badges"]) {
      expect((await admin.from(table).select("*").eq("user_id", target.id)).data).toEqual([]);
    }
    const kept = await admin
      .from("motivation_items")
      .select("status, suggested_by")
      .eq("id", suggestion.data?.id)
      .single();
    expect(kept.data).toEqual({ status: "approved", suggested_by: null });
    expect((await admin.from("group_badges").select("badge_key")).data?.length).toBe(
      groupBadgesBefore,
    );
    expect((await admin.auth.admin.getUserById(target.id)).data.user).toBeNull();
    await admin.from("motivation_items").delete().eq("id", suggestion.data?.id);
  });

  it("AC-02 a removed member's existing session stops working immediately", async () => {
    const organizer = await createMember("org3", { organizer: true });
    const target = await createMember("session");
    expect((await target.client.auth.getUser()).data.user?.id).toBe(target.id);
    await removeMember(deps(), { id: organizer.id }, { id: target.id, confirmed: true });
    expect((await target.client.auth.getUser()).data.user).toBeNull();
    expectNoRows(await target.client.from("profiles").select("id").eq("id", target.id));
  });

  it("AC-03 a removed person returns only with the current invite code, as a new member", async () => {
    const organizer = await createMember("org4", { organizer: true });
    const target = await createMember("again");
    const email = target.email;
    await removeMember(deps(), { id: organizer.id }, { id: target.id, confirmed: true });

    const access = createAccessPort(jar, env());
    expect(await requestJoin(access, { email, inviteCode: "not-the-code" })).toBe("invalid_invite");
    const code = (await adminClient().from("group_settings").select("invite_code").single()).data
      ?.invite_code;
    expect(await requestJoin(access, { email, inviteCode: code })).toBe("sent");
    const { data } = await adminClient().auth.admin.listUsers({ perPage: 1000 });
    const returned = data.users.find((u) => u.email === email);
    expect(returned).toBeDefined();
    expect(returned?.id).not.toBe(target.id);
    if (returned) await adminClient().auth.admin.deleteUser(returned.id);
  });

  it("AC-04 a Member's direct calls are denied and change nothing", async () => {
    const member = await createMember("plain");
    const victim = await createMember("victim");
    const d = deps();
    const before = (await adminClient().from("group_settings").select("invite_code").single()).data
      ?.invite_code;
    expect(await readMemberAdmin(d, { id: member.id })).toEqual({ status: "forbidden" });
    expect(await regenerateInviteCode(d, { id: member.id })).toEqual({ status: "forbidden" });
    expect(await removeMember(d, { id: member.id }, { id: victim.id, confirmed: true })).toEqual({
      status: "forbidden",
    });
    const after = (await adminClient().from("group_settings").select("invite_code").single()).data
      ?.invite_code;
    expect(after).toBe(before);
    expect(
      (await adminClient().from("profiles").select("id").eq("id", victim.id)).data,
    ).toHaveLength(1);
  });
});
