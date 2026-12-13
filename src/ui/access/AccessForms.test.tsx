// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccessFormState } from "@/domain/access";
import { JoinForm, NewLinkForm } from "./AccessForms";
import { joinMessages, newLinkMessages } from "./messages";

// Vitest globals are off, so Testing Library does not unmount between tests by itself.
afterEach(cleanup);

describe("access forms", () => {
  it("AC-02 shows the friendly Astro error for a rejected invite code", async () => {
    const action = vi.fn(async (): Promise<AccessFormState> => ({ status: "invalid_invite" }));
    render(<JoinForm action={action} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Invite code"), "wrong");
    await userEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(joinMessages.invalid_invite!),
    );
  });

  it("AC-01 confirms that a link was sent", async () => {
    const action = vi.fn(async (): Promise<AccessFormState> => ({ status: "sent" }));
    render(<JoinForm action={action} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Invite code"), "right");
    await userEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(joinMessages.sent!));
  });

  it("AC-04 the re-entry form gives one neutral answer that names no account", async () => {
    const action = vi.fn(async (): Promise<AccessFormState> => ({ status: "sent" }));
    render(<NewLinkForm action={action} />);
    await userEvent.type(screen.getByLabelText("Email"), "someone@b.co");
    await userEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(newLinkMessages.sent!),
    );
    expect(newLinkMessages.sent).toMatch(/^If that address belongs to a member/);
  });
});
