// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RESOURCE_CATEGORIES,
  type ResourceAdminView,
  type ResourceFormState,
  type ResourceView,
} from "@/domain/resources";
import { text } from "@/ui/text";
import { AddResourceForm, ResourceAdminItem, type FormAction } from "./ResourceAdminItem";
import { ResourceLibrary, type ResourceActions } from "./ResourceLibrary";
import { SuggestResourceForm } from "./SuggestResourceForm";

afterEach(cleanup);

const t = text.resources;
const a = text.resourceAdmin;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function resource(n: number, over: Partial<ResourceView> = {}): ResourceView {
  return {
    id: id(n),
    category: "gear",
    title: `Resource ${n}`,
    description: `About resource ${n}`,
    url: `https://example.com/r${n}`,
    ...over,
  };
}

function actions(over: Partial<ResourceActions> = {}): ResourceActions {
  return {
    search: vi.fn(async () => ({ status: "ok" as const, resources: [] })),
    report: vi.fn(async () => ({ status: "reported" })),
    opened: vi.fn(),
    ...over,
  };
}

describe("ResourceLibrary", () => {
  it("AC-01 shows the six categories with title, description, category, and link", () => {
    render(
      <ResourceLibrary
        initial={[resource(1), resource(2, { category: "endurance" })]}
        actions={actions()}
      />,
    );
    for (const key of RESOURCE_CATEGORIES) {
      expect(screen.getByRole("heading", { level: 2, name: t.categories[key] })).toBeVisible();
    }
    const gear = screen.getByRole("region", { name: t.categories.gear });
    expect(within(gear).getByRole("link", { name: /Resource 1/ })).toHaveAttribute(
      "href",
      "https://example.com/r1",
    );
    expect(within(gear).getByText("About resource 1")).toBeVisible();
    expect(within(gear).getByText("example.com")).toBeVisible();
    // A category without resources says so instead of disappearing.
    expect(
      within(screen.getByRole("region", { name: t.categories.hiking_strength })).getByText(
        t.emptyCategory,
      ),
    ).toBeVisible();
  });

  it("AC-02 searches on the server with the typed words and the chosen category", async () => {
    const search = vi.fn(async () => ({ status: "ok" as const, resources: [resource(3)] }));
    const user = userEvent.setup();
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ search })} />);
    await user.type(screen.getByRole("searchbox"), "boots");
    await user.click(screen.getByRole("button", { name: t.search.submit }));
    expect(await screen.findByRole("link", { name: /Resource 3/ })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Resource 1/ })).toBeNull();
    expect(search).toHaveBeenCalledWith({ query: "boots", category: null });
    // Only categories with a match remain while a filter is active.
    expect(screen.queryByRole("heading", { name: t.categories.endurance })).toBeNull();

    await user.selectOptions(screen.getByLabelText(t.search.category), "gear");
    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith({ query: "boots", category: "gear" }),
    );
  });

  it("AC-02 keeps the search words out of the address bar", async () => {
    const user = userEvent.setup();
    render(<ResourceLibrary initial={[]} actions={actions()} />);
    await user.type(screen.getByRole("searchbox"), "sore knee");
    await user.click(screen.getByRole("button", { name: t.search.submit }));
    await screen.findByText(t.noMatches);
    expect(window.location.search).toBe("");
    expect(window.location.href).not.toMatch(/knee/);
  });

  it("says so when nothing matches, and shows everything again on request", async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce({ status: "ok", resources: [] })
      .mockResolvedValueOnce({ status: "ok", resources: [resource(1)] });
    const user = userEvent.setup();
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ search })} />);
    await user.type(screen.getByRole("searchbox"), "zzz");
    await user.click(screen.getByRole("button", { name: t.search.submit }));
    expect(await screen.findByText(t.noMatches)).toBeVisible();
    await user.click(await screen.findByRole("button", { name: t.search.clear }));
    expect(await screen.findByRole("link", { name: /Resource 1/ })).toBeVisible();
    expect(search).toHaveBeenLastCalledWith({ query: "", category: null });
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.queryByText(t.noMatches)).toBeNull();
  });

  it("shows friendly messages when the search is refused or fails", async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce({ status: "invalid" })
      .mockResolvedValueOnce({ status: "unavailable" });
    const user = userEvent.setup();
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ search })} />);
    await user.click(screen.getByRole("button", { name: t.search.submit }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.search.invalid);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: t.search.submit })).toBeEnabled(),
    );
    await user.click(screen.getByRole("button", { name: t.search.submit }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(t.search.error));
    // The list the member already had stays.
    expect(screen.getByRole("link", { name: /Resource 1/ })).toBeVisible();
  });

  it("AC-04 reports a broken link with one action and keeps the resource", async () => {
    const report = vi.fn(async () => ({ status: "reported" }));
    const user = userEvent.setup();
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ report })} />);
    await user.click(screen.getByRole("button", { name: `${t.reportLabel} Resource 1` }));
    expect(report).toHaveBeenCalledWith(id(1));
    expect(await screen.findByText(t.reported)).toBeVisible();
    expect(screen.getByRole("link", { name: /Resource 1/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: t.reportLink })).toBeNull();
  });

  it("shows a friendly message when the report could not be passed on", async () => {
    const report = vi.fn(async () => ({ status: "unavailable" }));
    const user = userEvent.setup();
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ report })} />);
    await user.click(screen.getByRole("button", { name: `${t.reportLabel} Resource 1` }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.reportFailed);
    expect(screen.getByRole("button", { name: `${t.reportLabel} Resource 1` })).toBeVisible();
  });

  it("opens a link in a new tab without leaking the opener, and counts the open", async () => {
    const opened = vi.fn();
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ opened })} />);
    const link = screen.getByRole("link", { name: /Resource 1/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    link.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(link);
    expect(opened).toHaveBeenCalledTimes(1);
    // The count carries nothing about the resource.
    expect(opened).toHaveBeenCalledWith();
  });

  it("does not let a failed count get in the way", async () => {
    const opened = vi.fn(async () => {
      throw new Error("down");
    });
    render(<ResourceLibrary initial={[resource(1)]} actions={actions({ opened })} />);
    const link = screen.getByRole("link", { name: /Resource 1/ });
    link.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(link);
    expect(opened).toHaveBeenCalled();
  });

  it("AC-05 never links an address that fails the check, even if the server sent it", () => {
    render(
      <ResourceLibrary
        initial={[
          resource(1, { title: "Script", url: "javascript:alert(1)" }),
          resource(2, { title: "Internal", url: "https://169.254.169.254/latest" }),
          resource(3, { title: "Plain http", url: "http://example.com/" }),
        ]}
        actions={actions()}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Script")).toBeVisible();
    expect(screen.getAllByText(t.linkUnavailable)).toHaveLength(3);
  });

  it("SC-010 renders library text as text, and unexpected keys never reach the page", () => {
    const hostile = {
      ...resource(1, { title: "<img src=x onerror=alert(1)>", description: "<b>bold</b>" }),
      onClick: "alert(1)",
      dangerouslySetInnerHTML: { __html: "<i>x</i>" },
      style: "background:red",
      href: "javascript:alert(2)",
      className: "evil",
    } as ResourceView;
    const { container } = render(<ResourceLibrary initial={[hostile]} actions={actions()} />);
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeVisible();
    expect(screen.getByText("<b>bold</b>")).toBeVisible();
    expect(container.querySelector("img:not(.gw-astro-img), b, i")).toBeNull();
    const link = container.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://example.com/r1");
    expect(link.hasAttribute("style")).toBe(false);
    expect(link.hasAttribute("onclick")).toBe(false);
    expect(link.className).toBe("");
    expect(container.innerHTML).not.toContain("javascript:");
  });
});

describe("SuggestResourceForm", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.selectOptions(screen.getByLabelText(t.suggest.category), "gear");
    await user.type(screen.getByLabelText(t.suggest.name), "Poles guide");
    await user.type(screen.getByLabelText(t.suggest.url), "https://example.com/poles");
    await user.type(screen.getByLabelText(t.suggest.note), "Helpful");
  }

  it("AC-03 sends the fields and shows that an Organizer will look before it goes live", async () => {
    const action = vi.fn<
      (previous: ResourceFormState, form: FormData) => Promise<ResourceFormState>
    >(async () => ({ status: "saved" }));
    const user = userEvent.setup();
    render(<SuggestResourceForm action={action} />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: t.suggest.submit }));
    expect(await screen.findByText(t.suggest.saved)).toBeVisible();
    expect(Object.fromEntries(action.mock.calls[0]![1].entries())).toEqual({
      category: "gear",
      title: "Poles guide",
      url: "https://example.com/poles",
      note: "Helpful",
    });
  });

  it("marks the fields the server rejected", async () => {
    const action = vi.fn(async (): Promise<ResourceFormState> => ({
      status: "invalid",
      errors: { url: "url", title: "title" },
    }));
    const user = userEvent.setup();
    render(<SuggestResourceForm action={action} />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: t.suggest.submit }));
    expect(await screen.findByText(t.suggest.errors.url)).toBeVisible();
    expect(screen.getByText(t.suggest.errors.title)).toBeVisible();
    expect(screen.getByLabelText(t.suggest.url)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(t.suggest.errors.form);
  });

  it("shows a friendly message when saving failed", async () => {
    const action = vi.fn(async (): Promise<ResourceFormState> => ({ status: "unavailable" }));
    const user = userEvent.setup();
    render(<SuggestResourceForm action={action} />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: t.suggest.submit }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.suggest.unavailable);
  });

  it("FR-8.5 offers no way to approve or publish", () => {
    render(<SuggestResourceForm action={async () => ({ status: "idle" })} />);
    expect(screen.queryByText(/approve|publish/i)).toBeNull();
    expect(document.querySelector("[name=status], [name=approved], [name=intent]")).toBeNull();
  });
});

function admin(n: number, over: Partial<ResourceAdminView> = {}): ResourceAdminView {
  const url = `https://example.com/r${n}`;
  return {
    id: id(n),
    category: "gear",
    title: `Resource ${n}`,
    description: `About resource ${n}`,
    url,
    href: url,
    status: "approved",
    note: null,
    flagged: false,
    ...over,
  };
}

function adminActions(
  over: Partial<Record<"save" | "reject" | "remove" | "check", FormAction>> = {},
) {
  const ok: FormAction = vi.fn(async () => ({ status: "saved" as const }));
  return { save: ok, reject: ok, remove: ok, check: ok, ...over };
}

describe("ResourceAdminItem", () => {
  it("FR-10.1 shows a pending suggestion with the member's note and an Approve button", async () => {
    const save = vi.fn<FormAction>(async () => ({ status: "saved" }));
    const user = userEvent.setup();
    render(
      <ul>
        <ResourceAdminItem
          resource={admin(1, { status: "pending", description: "", note: "Read <b>this</b>" })}
          actions={adminActions({ save })}
        />
      </ul>,
    );
    expect(screen.getByText("Read <b>this</b>", { selector: "p" })).toBeVisible();
    // The note is the starting point for the description the Organizer must write.
    expect(screen.getByLabelText(a.fields.description)).toHaveValue("Read <b>this</b>");
    await user.click(screen.getByRole("button", { name: a.approve }));
    expect(await screen.findByText(a.saved)).toBeVisible();
    const form = save.mock.calls[0]![1];
    expect(form.get("intent")).toBe("approve");
    expect(form.get("title")).toBe("Resource 1");
    expect(form.get("category")).toBe("gear");
    expect(screen.queryByRole("button", { name: a.remove.action })).toBeNull();
  });

  it("FR-10.2 rejects a pending suggestion", async () => {
    const reject = vi.fn<FormAction>(async () => ({ status: "saved" }));
    render(
      <ul>
        <ResourceAdminItem
          resource={admin(1, { status: "pending" })}
          actions={adminActions({ reject })}
        />
      </ul>,
    );
    await userEvent.click(screen.getByRole("button", { name: `${a.reject} Resource 1` }));
    await waitFor(() => expect(reject).toHaveBeenCalledTimes(1));
  });

  it("FR-8.7 saves an edit to a live resource without the approve intent", async () => {
    const save = vi.fn<FormAction>(async () => ({ status: "saved" }));
    const user = userEvent.setup();
    render(
      <ul>
        <ResourceAdminItem resource={admin(1)} actions={adminActions({ save })} />
      </ul>,
    );
    await user.clear(screen.getByLabelText(a.fields.title));
    await user.type(screen.getByLabelText(a.fields.title), "Better title");
    await user.click(screen.getByRole("button", { name: a.save }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const form = save.mock.calls[0]![1];
    expect(form.get("intent")).toBe("save");
    expect(form.get("title")).toBe("Better title");
  });

  it("AC-04 FR-10.3 a flagged link offers to clear the report after checking", async () => {
    const check = vi.fn<FormAction>(async () => ({ status: "saved" }));
    render(
      <ul>
        <ResourceAdminItem
          resource={admin(1, { flagged: true })}
          actions={adminActions({ check })}
        />
      </ul>,
    );
    await userEvent.click(screen.getByRole("button", { name: `${a.checked} Resource 1` }));
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("link", { name: `${a.openLinkLabel} Resource 1` })).toHaveAttribute(
      "href",
      "https://example.com/r1",
    );
  });

  it("does not offer to clear a report that is not there", () => {
    render(
      <ul>
        <ResourceAdminItem resource={admin(1)} actions={adminActions()} />
      </ul>,
    );
    expect(screen.queryByRole("button", { name: new RegExp(a.checked) })).toBeNull();
  });

  it("FR-8.7 removal needs a confirmation, and keeping it changes nothing", async () => {
    const remove = vi.fn<FormAction>(async () => ({ status: "saved" }));
    const user = userEvent.setup();
    render(
      <ul>
        <ResourceAdminItem resource={admin(1)} actions={adminActions({ remove })} />
      </ul>,
    );
    await user.click(screen.getByRole("button", { name: `${a.remove.action} Resource 1` }));
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent(a.remove.explain);
    await user.click(screen.getByRole("button", { name: a.remove.keep }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(remove).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: `${a.remove.action} Resource 1` }));
    await user.click(screen.getByRole("button", { name: a.remove.confirm }));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });

  it("SC-009 an address that fails the check is shown as text, never as a link", () => {
    render(
      <ul>
        <ResourceAdminItem
          resource={admin(1, { url: "javascript:alert(1)", href: null })}
          actions={adminActions()}
        />
      </ul>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(a.noLink)).toBeVisible();
    expect(screen.getByLabelText(a.fields.url)).toHaveValue("javascript:alert(1)");
  });

  it("shows why an action failed, in friendly words", async () => {
    const results: ResourceFormState[] = [
      { status: "forbidden" },
      { status: "not_found" },
      { status: "unavailable" },
      { status: "invalid", errors: { url: "url" } },
    ];
    const expected = [a.errors.forbidden, a.errors.notFound, a.errors.unavailable, a.errors.form];
    for (const [index, result] of results.entries()) {
      const save = vi.fn<FormAction>(async () => result);
      render(
        <ul>
          <ResourceAdminItem resource={admin(1)} actions={adminActions({ save })} />
        </ul>,
      );
      await userEvent.click(screen.getByRole("button", { name: a.save }));
      expect(await screen.findByRole("alert")).toHaveTextContent(expected[index]!);
      cleanup();
    }
  });

  it("shows a failed action next to its button", async () => {
    const reject = vi.fn<FormAction>(async () => ({ status: "unavailable" }));
    render(
      <ul>
        <ResourceAdminItem
          resource={admin(1, { status: "pending" })}
          actions={adminActions({ reject })}
        />
      </ul>,
    );
    await userEvent.click(screen.getByRole("button", { name: `${a.reject} Resource 1` }));
    expect(await screen.findByRole("alert")).toHaveTextContent(a.errors.unavailable);
  });
});

describe("AddResourceForm", () => {
  it("FR-8.7 sends the fields of a new resource", async () => {
    const action = vi.fn<FormAction>(async () => ({ status: "saved" }));
    const user = userEvent.setup();
    render(<AddResourceForm action={action} />);
    await user.selectOptions(screen.getByLabelText(a.fields.category), "endurance");
    await user.type(screen.getByLabelText(a.fields.title), "Pacing");
    await user.type(screen.getByLabelText(a.fields.url), "https://example.com/pacing");
    await user.type(screen.getByLabelText(a.fields.description), "How to pace a long day");
    await user.click(screen.getByRole("button", { name: a.add }));
    expect(await screen.findByText(a.added)).toBeVisible();
    expect(Object.fromEntries(action.mock.calls[0]![1].entries())).toEqual({
      category: "endurance",
      title: "Pacing",
      url: "https://example.com/pacing",
      description: "How to pace a long day",
    });
  });

  it("marks the fields the server rejected", async () => {
    const action = vi.fn<FormAction>(async () => ({
      status: "invalid",
      errors: { description: "description", url: "url" },
    }));
    const user = userEvent.setup();
    render(<AddResourceForm action={action} />);
    await user.selectOptions(screen.getByLabelText(a.fields.category), "gear");
    await user.type(screen.getByLabelText(a.fields.title), "x");
    await user.type(screen.getByLabelText(a.fields.url), "https://example.com/x");
    await user.type(screen.getByLabelText(a.fields.description), "x");
    await user.click(screen.getByRole("button", { name: a.add }));
    expect(await screen.findByText(a.errors.description)).toBeVisible();
    expect(screen.getByText(a.errors.url)).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(a.errors.form);
  });
});
