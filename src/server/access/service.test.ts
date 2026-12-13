import { describe, expect, it, vi } from "vitest";
import {
  completeSignIn,
  currentMember,
  requestJoin,
  requestNewLink,
  type AccessPort,
} from "./service";

function fakePort(overrides: Partial<AccessPort> = {}) {
  const members = new Set<string>();
  const sent: string[] = [];
  const port: AccessPort = {
    getInviteCode: async () => "current-code",
    ensureMember: async (email) => void members.add(email),
    sendLink: async (email) => {
      // Mirrors Supabase with signups disabled: only existing users get a link.
      if (!members.has(email)) throw new Error("signups not allowed");
      sent.push(email);
    },
    exchangeCode: async (code) => code === "good-code",
    getUser: async () => ({ id: "user-1" }),
    ...overrides,
  };
  return { port, members, sent };
}

describe("REQ-003 acceptance criteria", () => {
  it("AC-01 a valid invite code and email request exactly one passwordless link", async () => {
    const { port, sent } = fakePort();
    const status = await requestJoin(port, {
      email: "Ann@Example.com",
      inviteCode: "current-code",
    });
    expect(status).toBe("sent");
    expect(sent).toEqual(["ann@example.com"]);
  });

  it("AC-02 an invalid invite code is denied with a friendly status and sends no link", async () => {
    const { port, sent, members } = fakePort();
    const status = await requestJoin(port, { email: "ann@example.com", inviteCode: "wrong" });
    expect(status).toBe("invalid_invite");
    expect(sent).toEqual([]);
    expect(members.size).toBe(0);
  });

  it("AC-02 an expired (replaced) invite code is denied and sends no link", async () => {
    const { port, sent } = fakePort({ getInviteCode: async () => "regenerated-code" });
    const status = await requestJoin(port, {
      email: "ann@example.com",
      inviteCode: "current-code",
    });
    expect(status).toBe("invalid_invite");
    expect(sent).toEqual([]);
  });

  it("AC-03 a valid callback code yields a session; an invalid one does not", async () => {
    const { port } = fakePort();
    expect(await completeSignIn(port, "good-code")).toBe(true);
    expect(await completeSignIn(port, "bad-code")).toBe(false);
  });

  it("AC-04 a new link is offered with the same answer for members and non-members", async () => {
    const { port, sent } = fakePort();
    await requestJoin(port, { email: "member@example.com", inviteCode: "current-code" });
    sent.length = 0;

    const forMember = await requestNewLink(port, { email: "member@example.com" });
    const forStranger = await requestNewLink(port, { email: "stranger@example.com" });
    expect(forMember).toBe("sent");
    expect(forStranger).toBe("sent");
    expect(sent).toEqual(["member@example.com"]);
  });
});

describe("REQ-003 security and failure behavior", () => {
  it("a wrong invite code never reaches the provider's user or email calls", async () => {
    const ensureMember = vi.fn();
    const sendLink = vi.fn();
    const { port } = fakePort({ ensureMember, sendLink });
    await requestJoin(port, { email: "ann@example.com", inviteCode: "nope" });
    expect(ensureMember).not.toHaveBeenCalled();
    expect(sendLink).not.toHaveBeenCalled();
  });

  it("no configured invite code denies admission", async () => {
    const { port } = fakePort({ getInviteCode: async () => null });
    expect(await requestJoin(port, { email: "a@b.co", inviteCode: "anything" })).toBe(
      "invalid_invite",
    );
  });

  it("malformed input is rejected before any provider call", async () => {
    const getInviteCode = vi.fn();
    const { port } = fakePort({ getInviteCode });
    expect(await requestJoin(port, { email: "nope", inviteCode: "x" })).toBe("invalid_input");
    expect(await requestJoin(port, { email: "a@b.co", inviteCode: "" })).toBe("invalid_input");
    expect(await requestNewLink(port, { email: 12 })).toBe("invalid_input");
    expect(getInviteCode).not.toHaveBeenCalled();
  });

  it("forged role or group claims in the input are ignored", async () => {
    const ensureMember = vi.fn(async () => undefined);
    const sendLink = vi.fn(async () => undefined);
    const { port } = fakePort({ ensureMember, sendLink });
    const forged = { email: "ann@example.com", inviteCode: "wrong", role: "organizer", group: "x" };
    expect(await requestJoin(port, forged)).toBe("invalid_invite");
    expect(ensureMember).not.toHaveBeenCalled();
  });

  it("a replayed callback code fails the second time", async () => {
    const used = new Set<string>();
    const { port } = fakePort({
      exchangeCode: async (code) => (used.has(code) ? false : (used.add(code), true)),
    });
    expect(await completeSignIn(port, "one-time")).toBe(true);
    expect(await completeSignIn(port, "one-time")).toBe(false);
  });

  it("a missing, empty, or oversized callback code never calls the provider", async () => {
    const exchangeCode = vi.fn(async () => true);
    const { port } = fakePort({ exchangeCode });
    for (const code of [null, "", "x".repeat(5000)])
      expect(await completeSignIn(port, code)).toBe(false);
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it("provider failures fail closed and do not leak details", async () => {
    const boom = async () => {
      throw new Error("secret detail");
    };
    expect(
      await requestJoin(fakePort({ getInviteCode: boom }).port, {
        email: "a@b.co",
        inviteCode: "x",
      }),
    ).toBe("unavailable");
    expect(
      await requestJoin(fakePort({ sendLink: boom }).port, {
        email: "a@b.co",
        inviteCode: "current-code",
      }),
    ).toBe("unavailable");
    expect(await completeSignIn(fakePort({ exchangeCode: boom }).port, "code")).toBe(false);
    expect(await currentMember(fakePort({ getUser: boom }).port)).toBeNull();
  });

  it("the current member comes from the verified provider session", async () => {
    expect(await currentMember(fakePort().port)).toEqual({ id: "user-1" });
    expect(await currentMember(fakePort({ getUser: async () => null }).port)).toBeNull();
  });
});
