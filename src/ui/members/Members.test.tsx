// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MemberItem } from "@/domain/members";
import { text } from "@/ui/text";
import { InviteCodePanel } from "./InviteCodePanel";
import { MemberRow } from "./MemberRow";

afterEach(cleanup);

function member(overrides: Partial<MemberItem> = {}): MemberItem {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    displayName: "Mia <b>",
    avatar: { kind: "emoji", value: "🐐" },
    joinedAt: "2026-12-01T10:00:00Z",
    isOrganizer: false,
    isYou: false,
    ...overrides,
  };
}

describe("MemberRow", () => {
  it("AC-02 removal needs an explicit confirmation that says what is deleted and what stays", async () => {
    const action = vi.fn().mockResolvedValue({ status: "removed" });
    render(<MemberRow member={member()} action={action} />);
    await userEvent.click(screen.getByRole("button", { name: /Remove Mia/ }));
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Earned group badges stay");
    await userEvent.click(screen.getByRole("button", { name: text.members.remove.confirm }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect((action.mock.calls[0][1] as FormData).get("confirmed")).toBe("yes");
  });

  it("keeping the member closes the confirmation without a request", async () => {
    const action = vi.fn();
    render(<MemberRow member={member()} action={action} />);
    await userEvent.click(screen.getByRole("button", { name: /Remove Mia/ }));
    await userEvent.click(screen.getByRole("button", { name: text.members.remove.keep }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });

  it("renders a member name as text, never as markup", () => {
    render(<MemberRow member={member()} action={vi.fn()} />);
    expect(screen.getByText(/Mia <b>/)).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
  });

  it("offers no remove control for Organizers or for yourself", () => {
    const { rerender } = render(
      <MemberRow member={member({ isOrganizer: true })} action={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    rerender(<MemberRow member={member({ isYou: true })} action={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it.each([
    ["forbidden", text.members.forbidden],
    ["not_found", text.members.errors.notFound],
    ["not_removable", text.members.errors.notRemovable],
    ["unavailable", text.members.errors.unavailable],
  ] as const)("shows a friendly message for %s", async (status, message) => {
    const action = vi.fn().mockResolvedValue({ status });
    render(<MemberRow member={member()} action={action} />);
    await userEvent.click(screen.getByRole("button", { name: /Remove Mia/ }));
    await userEvent.click(screen.getByRole("button", { name: text.members.remove.confirm }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});

describe("InviteCodePanel", () => {
  it("AC-01 shows the code and says members are not affected by a new one", () => {
    render(
      <InviteCodePanel code="abc123def456" updatedAt="2026-12-10T08:00:00Z" action={vi.fn()} />,
    );
    expect(screen.getByTestId("invite-code")).toHaveTextContent("abc123def456");
    expect(
      screen.getByText(/Members who already have an account are not affected/),
    ).toBeInTheDocument();
  });

  it("AC-01 regeneration confirms, and failures are reported plainly", async () => {
    const action = vi.fn().mockResolvedValueOnce({ status: "regenerated" });
    render(<InviteCodePanel code="a" updatedAt="2026-12-10T08:00:00Z" action={action} />);
    await userEvent.click(screen.getByRole("button", { name: text.members.invite.regenerate }));
    expect(await screen.findByRole("status")).toHaveTextContent(text.members.invite.regenerated);
  });

  it.each([
    ["forbidden", text.members.forbidden],
    ["unavailable", text.members.errors.unavailable],
  ] as const)("AC-04 shows %s", async (status, message) => {
    const action = vi.fn().mockResolvedValue({ status });
    render(<InviteCodePanel code="a" updatedAt="2026-12-10T08:00:00Z" action={action} />);
    await userEvent.click(screen.getByRole("button", { name: text.members.invite.regenerate }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});
