import { beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("./supabase-admin", () => ({ createAdminClient }));

import { DeniedError } from "@/server/members/service";
import type { CookieStore } from "./supabase-access";
import { createMemberAdminStore, createMemberRemovalStore } from "./supabase-members";

const env = {
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SITE_URL: "https://gams.example",
  NODE_ENV: "production",
};

type Result = { data?: unknown; error?: unknown };

/** A query chain that records its calls and settles with the given result. */
function query(result: Result) {
  const calls: [string, ...unknown[]][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq", "order"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  const settle = async () => ({ data: result.data ?? null, error: result.error ?? null });
  chain.maybeSingle = async () => {
    calls.push(["maybeSingle"]);
    return settle();
  };
  chain.then = (resolve: (value: unknown) => unknown) => settle().then(resolve);
  return { chain, calls };
}

function clientWith(tables: Record<string, Result>) {
  const queries: Record<string, ReturnType<typeof query>> = {};
  for (const [name, result] of Object.entries(tables)) queries[name] = query(result);
  createServerClient.mockReturnValue({ from: (name: string) => queries[name].chain });
  return queries;
}

const cookies: CookieStore = { getAll: () => [], set: () => undefined };

beforeEach(() => {
  createServerClient.mockReset();
  createAdminClient.mockReset();
});

describe("member admin store", () => {
  it("isOrganizer is true only when a role row exists, and fails on errors", async () => {
    clientWith({ organizers: { data: { user_id: "u1" } } });
    expect(await createMemberAdminStore(cookies, env).isOrganizer("u1")).toBe(true);
    clientWith({ organizers: { data: null } });
    expect(await createMemberAdminStore(cookies, env).isOrganizer("u1")).toBe(false);
    clientWith({ organizers: { error: { message: "x" } } });
    await expect(createMemberAdminStore(cookies, env).isOrganizer("u1")).rejects.toThrow();
  });

  it("getInvite returns the code, denies when the policy hides the row, throws on errors", async () => {
    clientWith({
      group_settings: {
        data: { invite_code: "abc", invite_code_updated_at: "2026-12-10T00:00:00Z" },
      },
    });
    expect(await createMemberAdminStore(cookies, env).getInvite()).toEqual({
      code: "abc",
      updatedAt: "2026-12-10T00:00:00Z",
    });
    clientWith({ group_settings: { data: null } });
    await expect(createMemberAdminStore(cookies, env).getInvite()).rejects.toBeInstanceOf(
      DeniedError,
    );
    clientWith({ group_settings: { error: { message: "x" } } });
    await expect(createMemberAdminStore(cookies, env).getInvite()).rejects.toThrow(
      "could not read the invite code",
    );
  });

  it("setInviteCode updates the single settings row and detects a policy that refuses", async () => {
    const ok = clientWith({ group_settings: { data: [{ id: true }] } });
    await createMemberAdminStore(cookies, env).setInviteCode("newcode");
    const update = ok.group_settings.calls.find(([name]) => name === "update");
    expect(update?.[1]).toMatchObject({ invite_code: "newcode" });
    expect(ok.group_settings.calls).toContainEqual(["eq", "id", true]);

    clientWith({ group_settings: { data: [] } });
    await expect(createMemberAdminStore(cookies, env).setInviteCode("x")).rejects.toBeInstanceOf(
      DeniedError,
    );
    clientWith({ group_settings: { error: { message: "x" } } });
    await expect(createMemberAdminStore(cookies, env).setInviteCode("x")).rejects.toThrow(
      "could not save the invite code",
    );
  });

  it("listMembers maps profiles to display data and flags Organizers", async () => {
    clientWith({
      profiles: {
        data: [
          {
            id: "u1",
            display_name: "Olga",
            avatar_kind: "emoji",
            avatar_value: "🥾",
            created_at: "2026-12-01T00:00:00Z",
          },
          {
            id: "u2",
            display_name: "Mia",
            avatar_kind: "emoji",
            avatar_value: "🐐",
            created_at: "2026-12-02T00:00:00Z",
          },
        ],
      },
      organizers: { data: [{ user_id: "u1" }] },
    });
    const members = await createMemberAdminStore(cookies, env).listMembers();
    expect(members.map((m) => [m.id, m.isOrganizer])).toEqual([
      ["u1", true],
      ["u2", false],
    ]);
    expect(members[0]).not.toHaveProperty("email");
  });

  it("listMembers copes with empty results and throws on errors", async () => {
    clientWith({ profiles: { data: null }, organizers: { data: null } });
    expect(await createMemberAdminStore(cookies, env).listMembers()).toEqual([]);
    clientWith({ profiles: { error: { message: "x" } }, organizers: { data: [] } });
    await expect(createMemberAdminStore(cookies, env).listMembers()).rejects.toThrow();
  });

  it("writes through the session cookies with the required flags", async () => {
    clientWith({ organizers: { data: null } });
    const set = vi.fn();
    await createMemberAdminStore(
      { getAll: () => [{ name: "a", value: "b" }], set },
      env,
    ).isOrganizer("u");
    const options = createServerClient.mock.calls[0][2];
    expect(options.cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    options.cookies.setAll([{ name: "s", value: "v", options: { maxAge: 5 } }]);
    expect(set).toHaveBeenCalledWith(
      "s",
      "v",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 5 }),
    );
  });
});

describe("member removal store", () => {
  function admin(error: { code?: string } | null) {
    const deleteUser = vi.fn().mockResolvedValue({ error });
    createAdminClient.mockReturnValue({ auth: { admin: { deleteUser } } });
    return deleteUser;
  }

  it("deletes the Auth user with the service-role client", async () => {
    const deleteUser = admin(null);
    expect(await createMemberRemovalStore(env).deleteMember("u1")).toBe(true);
    expect(deleteUser).toHaveBeenCalledWith("u1");
  });

  it("says false for a user that does not exist and throws on other errors", async () => {
    admin({ code: "user_not_found" });
    expect(await createMemberRemovalStore(env).deleteMember("u1")).toBe(false);
    admin({ code: "unexpected_failure" });
    await expect(createMemberRemovalStore(env).deleteMember("u1")).rejects.toThrow(
      "could not remove the member",
    );
  });
});
