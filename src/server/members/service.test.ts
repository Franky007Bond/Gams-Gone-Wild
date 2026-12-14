import { describe, expect, it } from "vitest";
import type { MemberItem } from "@/domain/members";
import {
  DeniedError,
  readMemberAdmin,
  regenerateInviteCode,
  removeMember,
  type MemberDeps,
} from "./service";

const ORGANIZER = { id: "11111111-1111-4111-8111-111111111111" };
const MEMBER = { id: "22222222-2222-4222-8222-222222222222" };
const OTHER = { id: "33333333-3333-4333-8333-333333333333" };
const OTHER_ORGANIZER = "44444444-4444-4444-8444-444444444444";

function row(id: string, name: string, isOrganizer = false): Omit<MemberItem, "isYou"> {
  return {
    id,
    displayName: name,
    avatar: { kind: "emoji", value: "🥾" },
    joinedAt: "2026-12-01T10:00:00Z",
    isOrganizer,
  };
}

function setup(options: { organizers?: string[]; failRead?: boolean; denyWrite?: boolean } = {}) {
  const organizers = options.organizers ?? [ORGANIZER.id, OTHER_ORGANIZER];
  const state = {
    code: "oldcode00000",
    writes: [] as string[],
    deleted: [] as string[],
    members: [
      row(ORGANIZER.id, "Olga", true),
      row(OTHER_ORGANIZER, "Otto", true),
      row(MEMBER.id, "Mia"),
      row(OTHER.id, "Max"),
    ],
    failRemoval: false,
  };
  const deps: MemberDeps = {
    generateCode: () => "newcode00000",
    store: {
      async isOrganizer(userId) {
        return organizers.includes(userId);
      },
      async getInvite() {
        if (options.failRead) throw new Error("down");
        return { code: state.code, updatedAt: "2026-12-10T08:00:00Z" };
      },
      async setInviteCode(code) {
        if (options.denyWrite) throw new DeniedError();
        state.writes.push(code);
        state.code = code;
      },
      async listMembers() {
        return state.members.filter((m) => !state.deleted.includes(m.id));
      },
    },
    removal: {
      async deleteMember(userId) {
        if (state.failRemoval) throw new Error("down");
        if (!state.members.some((m) => m.id === userId) || state.deleted.includes(userId)) {
          return false;
        }
        state.deleted.push(userId);
        return true;
      },
    },
  };
  return { deps, state };
}

describe("REQ-005 member list", () => {
  it("lists every member for an Organizer, marking the caller and Organizers", async () => {
    const { deps } = setup();
    const result = await readMemberAdmin(deps, ORGANIZER);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.view.inviteCode).toBe("oldcode00000");
    expect(result.view.members).toHaveLength(4);
    expect(result.view.members.find((m) => m.id === ORGANIZER.id)?.isYou).toBe(true);
    expect(result.view.members.find((m) => m.id === MEMBER.id)?.isOrganizer).toBe(false);
  });

  it("AC-04 a Member gets no list and no invite code", async () => {
    const { deps } = setup();
    expect(await readMemberAdmin(deps, MEMBER)).toEqual({ status: "forbidden" });
  });

  it("answers forbidden when the database hides the invite code, unavailable on other failures", async () => {
    const hidden = setup();
    hidden.deps.store.getInvite = async () => {
      throw new DeniedError();
    };
    expect(await readMemberAdmin(hidden.deps, ORGANIZER)).toEqual({ status: "forbidden" });
    expect(await readMemberAdmin(setup({ failRead: true }).deps, ORGANIZER)).toEqual({
      status: "unavailable",
    });
  });
});

describe("REQ-005 invite code regeneration", () => {
  it("AC-01 an Organizer's regeneration replaces the code and touches no member", async () => {
    const { deps, state } = setup();
    const result = await regenerateInviteCode(deps, ORGANIZER);
    expect(result).toEqual({ status: "done", inviteCode: "newcode00000" });
    expect(state.code).toBe("newcode00000");
    expect(state.deleted).toEqual([]);
    expect(state.members).toHaveLength(4);
  });

  it("AC-01 the default generator produces a fresh 12-character code each time", async () => {
    const { deps, state } = setup();
    delete deps.generateCode;
    await regenerateInviteCode(deps, ORGANIZER);
    const first = state.code;
    await regenerateInviteCode(deps, ORGANIZER);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    expect(state.code).toMatch(/^[0-9a-f]{12}$/);
    expect(state.code).not.toBe(first);
  });

  it("AC-04 a Member's regeneration is denied and the code is unchanged", async () => {
    const { deps, state } = setup();
    expect(await regenerateInviteCode(deps, MEMBER)).toEqual({ status: "forbidden" });
    expect(state.writes).toEqual([]);
    expect(state.code).toBe("oldcode00000");
  });

  it("AC-04 a refusal by the database is reported as forbidden; other failures as unavailable", async () => {
    expect(await regenerateInviteCode(setup({ denyWrite: true }).deps, ORGANIZER)).toEqual({
      status: "forbidden",
    });
    const broken = setup();
    broken.deps.store.setInviteCode = async () => {
      throw new Error("down");
    };
    expect(await regenerateInviteCode(broken.deps, ORGANIZER)).toEqual({ status: "unavailable" });
  });
});

describe("REQ-005 member removal", () => {
  it("AC-02 a confirmed removal by an Organizer deletes the member and the list shrinks", async () => {
    const { deps, state } = setup();
    expect(await removeMember(deps, ORGANIZER, { id: MEMBER.id, confirmed: true })).toEqual({
      status: "removed",
    });
    expect(state.deleted).toEqual([MEMBER.id]);
    const after = await readMemberAdmin(deps, ORGANIZER);
    expect(after.status === "ok" && after.view.members.map((m) => m.id)).not.toContain(MEMBER.id);
  });

  it("AC-02 removal without explicit confirmation deletes nothing", async () => {
    const { deps, state } = setup();
    for (const confirmed of [false, undefined, "yes", 1, null]) {
      expect(await removeMember(deps, ORGANIZER, { id: MEMBER.id, confirmed })).toEqual({
        status: "confirmation_required",
      });
    }
    expect(state.deleted).toEqual([]);
  });

  it("AC-02 removing a member that is already gone, or an invalid id, changes nothing", async () => {
    const { deps, state } = setup();
    expect(await removeMember(deps, ORGANIZER, { id: "not-a-uuid", confirmed: true })).toEqual({
      status: "not_found",
    });
    expect(
      await removeMember(deps, ORGANIZER, {
        id: "99999999-9999-4999-8999-999999999999",
        confirmed: true,
      }),
    ).toEqual({ status: "not_found" });
    // The listing found the member, but it vanished before the delete (a race with another Organizer).
    deps.removal.deleteMember = async () => false;
    expect(await removeMember(deps, ORGANIZER, { id: MEMBER.id, confirmed: true })).toEqual({
      status: "not_found",
    });
    expect(state.deleted).toEqual([]);
  });

  it("AC-04 a Member cannot remove anyone, including themselves, and nothing changes", async () => {
    const { deps, state } = setup();
    for (const id of [OTHER.id, MEMBER.id, ORGANIZER.id]) {
      expect(await removeMember(deps, MEMBER, { id, confirmed: true })).toEqual({
        status: "forbidden",
      });
    }
    expect(state.deleted).toEqual([]);
  });

  it("AC-04 a Member learns nothing about who exists, even with a bad id", async () => {
    const { deps } = setup();
    expect(await removeMember(deps, MEMBER, { id: "nope", confirmed: false })).toEqual({
      status: "forbidden",
    });
  });

  it("an Organizer cannot be removed, and cannot remove themselves (fails closed, undecided)", async () => {
    const { deps, state } = setup();
    for (const id of [ORGANIZER.id, OTHER_ORGANIZER]) {
      expect(await removeMember(deps, ORGANIZER, { id, confirmed: true })).toEqual({
        status: "not_removable",
      });
    }
    expect(state.deleted).toEqual([]);
  });

  it("reports unavailable without partial state when the removal fails", async () => {
    const { deps, state } = setup();
    state.failRemoval = true;
    expect(await removeMember(deps, ORGANIZER, { id: MEMBER.id, confirmed: true })).toEqual({
      status: "unavailable",
    });
    expect(state.deleted).toEqual([]);
  });

  it("reports forbidden when the database refuses the caller", async () => {
    const { deps } = setup();
    deps.store.listMembers = async () => {
      throw new DeniedError();
    };
    expect(await removeMember(deps, ORGANIZER, { id: MEMBER.id, confirmed: true })).toEqual({
      status: "forbidden",
    });
  });

  it("AC-03 a removed person is gone from the group, so only a new join can bring them back", async () => {
    const { deps } = setup();
    await removeMember(deps, ORGANIZER, { id: OTHER.id, confirmed: true });
    // A second removal finds nobody: the earlier account no longer exists to be reused.
    expect(await removeMember(deps, ORGANIZER, { id: OTHER.id, confirmed: true })).toEqual({
      status: "not_found",
    });
  });
});
