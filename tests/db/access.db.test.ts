// Supabase Auth flow against a local stack (`pnpm supabase start`, then `pnpm test:db`).
import { afterAll, describe, expect, it } from "vitest";
import { createAccessPort, type CookieStore } from "@/server/adapters/supabase-access";
import { requestJoin, requestNewLink } from "@/server/access/service";
import { adminClient, createMember, deleteCreatedMembers, runId, stack } from "./helpers";

function memory(): CookieStore {
  const jar = new Map<string, string>();
  return {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name, value) => void jar.set(name, value),
  };
}

function port() {
  const { url, anonKey, serviceKey } = stack();
  return createAccessPort(memory(), {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    SITE_URL: "http://localhost:3000",
    NODE_ENV: "test",
  });
}

async function userExists(email: string) {
  const { data } = await adminClient().auth.admin.listUsers({ perPage: 1000 });
  return data.users.some((u) => u.email === email);
}

afterAll(async () => {
  await deleteCreatedMembers();
  const admin = adminClient();
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users.filter((x) => x.email?.startsWith(`join-${runId}`))) {
    await admin.auth.admin.deleteUser(u.id);
  }
});

describe("REQ-003 Supabase Auth flow", () => {
  it("AC-01 a valid invite code admits a new person and requests a link", async () => {
    const { data } = await adminClient().from("group_settings").select("invite_code").single();
    const email = `join-${runId}-new@example.test`;
    expect(await requestJoin(port(), { email, inviteCode: data?.invite_code })).toBe("sent");
    expect(await userExists(email)).toBe(true);
  });

  it("AC-02 a wrong invite code creates no user and sends nothing", async () => {
    const email = `join-${runId}-denied@example.test`;
    expect(await requestJoin(port(), { email, inviteCode: "not-the-code" })).toBe("invalid_invite");
    expect(await userExists(email)).toBe(false);
  });

  it("AC-04 a new-link request for a stranger gets the same answer and creates no user", async () => {
    const member = await createMember("relink");
    const email = `join-${runId}-stranger@example.test`;
    expect(await requestNewLink(port(), { email: member.email })).toBe("sent");
    expect(await requestNewLink(port(), { email })).toBe("sent");
    expect(await userExists(email)).toBe(false);
  });

  it("SC-001 a cookie-less request has no verified member", async () => {
    expect(await port().getUser()).toBeNull();
  });

  it("SC-018 a deleted member's access token stops verifying at getUser()", async () => {
    const member = await createMember("removed");
    const { data } = await member.client.auth.getSession();
    const token = data.session?.access_token ?? "";
    await adminClient().auth.admin.deleteUser(member.id);
    const verify = await adminClient().auth.getUser(token);
    expect(verify.data.user).toBeNull();
  });
});
