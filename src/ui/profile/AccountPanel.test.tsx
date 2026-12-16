// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { text } from "@/ui/text";
import { AccountPanel } from "./AccountPanel";

afterEach(cleanup);

describe("AccountPanel (REQ-018)", () => {
  it("AC-01 the export button asks the server with no arguments and offers the file as a download", async () => {
    const exportAction = vi
      .fn()
      .mockResolvedValue({ status: "ready", filename: "f.json", json: "{}" });
    const createObjectURL = vi.fn(() => "blob:test");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    render(<AccountPanel exportAction={exportAction} deleteAction={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: text.account.exportAction }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(exportAction).toHaveBeenCalledWith();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(await screen.findByRole("status")).toHaveTextContent(text.account.exportDone);
    click.mockRestore();
  });

  it("a failed export says so and downloads nothing", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    render(
      <AccountPanel
        exportAction={vi.fn().mockResolvedValue({ status: "unavailable" })}
        deleteAction={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: text.account.exportAction }));
    expect(await screen.findByRole("alert")).toHaveTextContent(text.account.exportFailed);
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("AC-02 deletion needs an explicit confirmation and sends only the confirmation", async () => {
    const deleteAction = vi.fn().mockResolvedValue({ status: "deleted" });
    render(<AccountPanel exportAction={vi.fn()} deleteAction={deleteAction} />);
    await userEvent.click(screen.getByRole("button", { name: text.account.deleteAction }));
    expect(deleteAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: text.account.deleteConfirm }));
    await waitFor(() => expect(deleteAction).toHaveBeenCalledTimes(1));
    const form = deleteAction.mock.calls[0][1] as FormData;
    expect([...form.keys()]).toEqual(["confirmed"]);
    expect(form.get("confirmed")).toBe("yes");
    expect(await screen.findByText(text.account.deleted)).toBeInTheDocument();
  });

  it("keeping the account closes the confirmation without a request", async () => {
    const deleteAction = vi.fn();
    render(<AccountPanel exportAction={vi.fn()} deleteAction={deleteAction} />);
    await userEvent.click(screen.getByRole("button", { name: text.account.deleteAction }));
    await userEvent.click(screen.getByRole("button", { name: text.account.deleteKeep }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(deleteAction).not.toHaveBeenCalled();
  });

  it("an Organizer is told to ask the project owner, and a failure is shown", async () => {
    const deleteAction = vi.fn().mockResolvedValueOnce({ status: "organizer_blocked" });
    render(<AccountPanel exportAction={vi.fn()} deleteAction={deleteAction} />);
    await userEvent.click(screen.getByRole("button", { name: text.account.deleteAction }));
    await userEvent.click(screen.getByRole("button", { name: text.account.deleteConfirm }));
    expect(await screen.findByRole("alert")).toHaveTextContent(text.account.organizerBlocked);
  });
});
