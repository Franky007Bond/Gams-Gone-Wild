import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "a", value: "b", path: "/" }]),
  set: vi.fn(),
}));
const redirect = vi.hoisted(() =>
  vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
);
const port = vi.hoisted(() => ({
  getInviteCode: vi.fn(),
  ensureMember: vi.fn(),
  sendLink: vi.fn(),
  exchangeCode: vi.fn(),
  getUser: vi.fn(),
}));
const createAccessPort = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => store }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/server/adapters/supabase-access", () => ({ createAccessPort }));

import {
  finishSignIn,
  getCurrentMember,
  requireMember,
  submitJoin,
  submitNewLink,
} from "./commands";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  createAccessPort.mockImplementation(() => port);
});

describe("access commands", () => {
  it("AC-01 join passes only email and invite code and reports sent", async () => {
    port.getInviteCode.mockResolvedValue("code");
    const result = await submitJoin(
      form({ email: "a@b.co", inviteCode: "code", role: "organizer" }),
    );
    expect(result).toEqual({ status: "sent" });
    expect(port.sendLink).toHaveBeenCalledWith("a@b.co");
  });

  it("AC-02 join with a wrong code is denied", async () => {
    port.getInviteCode.mockResolvedValue("code");
    expect(await submitJoin(form({ email: "a@b.co", inviteCode: "nope" }))).toEqual({
      status: "invalid_invite",
    });
    expect(port.sendLink).not.toHaveBeenCalled();
  });

  it("AC-04 new link always answers sent for a valid address", async () => {
    port.sendLink.mockRejectedValue(new Error("no such user"));
    expect(await submitNewLink(form({ email: "a@b.co" }))).toEqual({ status: "sent" });
  });

  it("adapter configuration errors fail closed", async () => {
    createAccessPort.mockImplementation(() => {
      throw new Error("misconfigured");
    });
    expect(await submitJoin(form({ email: "a@b.co", inviteCode: "c" }))).toEqual({
      status: "unavailable",
    });
    expect(await submitNewLink(form({ email: "a@b.co" }))).toEqual({ status: "unavailable" });
    expect(await finishSignIn("code")).toBe(false);
    expect(await getCurrentMember()).toBeNull();
  });

  it("finishSignIn reports whether the code produced a session", async () => {
    port.exchangeCode.mockResolvedValue(true);
    expect(await finishSignIn("code")).toBe(true);
    expect(await finishSignIn(null)).toBe(false);
  });

  it("wires the Next cookie store into the adapter", async () => {
    port.getUser.mockResolvedValue({ id: "u" });
    await getCurrentMember();
    const cookies = createAccessPort.mock.calls[0][0];
    expect(cookies.getAll()).toEqual([{ name: "a", value: "b" }]);
    cookies.set("n", "v", { httpOnly: true });
    expect(store.set).toHaveBeenCalledWith("n", "v", { httpOnly: true });
  });

  it("SC-001 requireMember returns the verified member or redirects to re-entry", async () => {
    port.getUser.mockResolvedValueOnce({ id: "u" });
    expect(await requireMember()).toEqual({ id: "u" });
    port.getUser.mockResolvedValueOnce(null);
    await expect(requireMember()).rejects.toThrow("REDIRECT /sign-in");
  });
});
