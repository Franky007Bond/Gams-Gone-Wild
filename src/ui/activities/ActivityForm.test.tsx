// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActivityFormState, DeleteFormState } from "@/domain/activity";
import { ACTIVITY_TYPES } from "@/domain/activity-types";
import type { OwnActivityView } from "@/domain/views";
import { text } from "@/ui/text";
import { ActivityForm } from "./ActivityForm";
import { ActivitySummary } from "./ActivitySummary";
import { DeleteActivity } from "./DeleteActivity";
import { fieldErrorMessage, formatDate, formatKm } from "./messages";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

// Type and duration are required, so the browser would block the submit without them.
async function fillRequiredAndSave() {
  await userEvent.click(screen.getByRole("radio", { name: text.activity.types.running }));
  await userEvent.type(screen.getByLabelText(text.activity.fields.durationMinutes), "30");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
}

const view: OwnActivityView = {
  id: "a1",
  date: "2026-12-13",
  type: "cycling",
  durationMinutes: 75,
  distanceKm: 30.5,
  elevationGainM: 400,
  effort: 7,
  effortForLoad: 7,
  effortEstimated: false,
  notes: "Windy",
  imported: false,
  onlyTotals: true,
};

describe("activity form", () => {
  it("FR-2.4 offers all seven activity types and the optional detail fields", () => {
    render(
      <ActivityForm
        action={vi.fn()}
        submitLabel={text.activity.actions.save}
        continueLabel={text.activity.actions.logAnother}
      />,
    );
    for (const type of ACTIVITY_TYPES) {
      expect(screen.getByRole("radio", { name: text.activity.types[type] })).toBeInTheDocument();
    }
    expect(screen.getAllByRole("radio", { name: /^(?:[1-9]|10)$/, hidden: true })).toHaveLength(10);
    expect(screen.getByLabelText(text.activity.fields.distanceKm)).toBeInTheDocument();
    expect(screen.getByLabelText(text.activity.fields.elevationGainM)).toBeInTheDocument();
    expect(screen.getByLabelText(text.activity.fields.notes)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: text.activity.actions.save })).toBeInTheDocument();
  });

  it("FR-2.3 defaults the date to today", () => {
    render(<ActivityForm action={vi.fn()} submitLabel="Save" continueLabel="Again" />);
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(screen.getByLabelText(text.activity.fields.date)).toHaveValue(expected);
  });

  it("sends only the named form fields to the action", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({ status: "idle" }));
    render(<ActivityForm action={action} submitLabel="Save" continueLabel="Again" />);
    await userEvent.click(screen.getByRole("radio", { name: text.activity.types.running }));
    await userEvent.type(screen.getByLabelText(text.activity.fields.durationMinutes), "40");
    await userEvent.click(screen.getByRole("radio", { name: "7", hidden: true }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    const sent = (action.mock.calls[0] as unknown as [ActivityFormState, FormData])[1];
    expect(sent.get("type")).toBe("running");
    expect(sent.get("durationMinutes")).toBe("40");
    expect(sent.get("effort")).toBe("7");
    expect([...sent.keys()].sort()).toEqual(
      ["date", "distanceKm", "durationMinutes", "effort", "elevationGainM", "notes", "type"].sort(),
    );
  });

  it("shows friendly field errors, keeps what the member typed, and opens the details", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({
      status: "invalid",
      errors: { durationMinutes: "out_of_range", distanceKm: "invalid" },
      values: { type: "running", durationMinutes: "0", distanceKm: "far", date: "2026-12-13" },
    }));
    render(<ActivityForm action={action} submitLabel="Save" continueLabel="Again" />);
    await fillRequiredAndSave();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.activity.errors.form),
    );
    const duration = screen.getByLabelText(text.activity.fields.durationMinutes);
    expect(duration).toHaveValue(0);
    expect(duration).toHaveAttribute("aria-invalid", "true");
    expect(duration).toHaveAccessibleDescription(
      fieldErrorMessage("durationMinutes", "out_of_range"),
    );
    expect(screen.getByRole("radio", { name: text.activity.types.running })).toBeChecked();
    expect(screen.getByLabelText(text.activity.fields.distanceKm)).toBeVisible();
  });

  it("shows a friendly message when saving is unavailable, and keeps the values", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({
      status: "unavailable",
      values: { type: "other", durationMinutes: "20", date: "2026-12-13" },
    }));
    render(<ActivityForm action={action} submitLabel="Save" continueLabel="Again" />);
    await fillRequiredAndSave();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.activity.errors.unavailable),
    );
    expect(screen.getByLabelText(text.activity.fields.durationMinutes)).toHaveValue(20);
  });

  it("shows a not-found message for an activity that is gone", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({ status: "not_found" }));
    render(<ActivityForm action={action} submitLabel="Save" continueLabel="Again" />);
    await fillRequiredAndSave();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.activity.errors.notFound),
    );
  });

  it("AC-03 shows an Astro celebration and any new badges after a save, then offers a fresh form", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({
      status: "saved",
      activity: view,
      newBadges: [{ key: "first_steps", name: "First Steps" }],
      goalReactions: [],
    }));
    render(
      <ActivityForm
        action={action}
        submitLabel="Save"
        continueLabel={text.activity.actions.logAnother}
      />,
    );
    await fillRequiredAndSave();
    await waitFor(() =>
      expect(screen.getByText(text.activity.savedCelebration)).toBeInTheDocument(),
    );
    expect(screen.getByRole("heading", { name: text.badges.celebrationOne })).toBeInTheDocument();
    expect(screen.getByText("First Steps")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: text.activity.actions.viewAll })).toHaveAttribute(
      "href",
      "/activities",
    );
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.logAnother }));
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("omits the badge section when nothing new was earned", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({
      status: "saved",
      activity: view,
      newBadges: [],
      goalReactions: [],
    }));
    render(<ActivityForm action={action} submitLabel="Save" continueLabel="Again" />);
    await fillRequiredAndSave();
    await waitFor(() =>
      expect(screen.getByText(text.activity.savedCelebration)).toBeInTheDocument(),
    );
    expect(screen.queryByText(text.badges.celebrationOne)).not.toBeInTheDocument();
    expect(screen.queryByText(text.goals.reactions.half, { exact: false })).not.toBeInTheDocument();
  });

  it("REQ-011 AC-02 shows one Astro reaction for each goal milestone the save crossed", async () => {
    const action = vi.fn(async (): Promise<ActivityFormState> => ({
      status: "saved",
      activity: view,
      newBadges: [],
      goalReactions: [
        { goalId: "g1", metric: "hours", milestone: "reached" },
        { goalId: "g2", metric: "sessions", milestone: "half" },
      ],
    }));
    render(<ActivityForm action={action} submitLabel="Save" continueLabel="Again" />);
    await fillRequiredAndSave();
    await waitFor(() =>
      expect(
        screen.getByText(`${text.goals.metrics.hours}: ${text.goals.reactions.reached}`),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByText(`${text.goals.metrics.sessions}: ${text.goals.reactions.half}`),
    ).toBeInTheDocument();
    expect(screen.queryByText(text.goals.reactions.exceeded, { exact: false })).toBeNull();
  });

  it("FR-2.10 pre-fills an existing activity for editing, including effort and only-totals", () => {
    render(
      <ActivityForm
        action={vi.fn()}
        initial={view}
        submitLabel="Save changes"
        continueLabel="Again"
      />,
    );
    expect(screen.getByRole("radio", { name: text.activity.types.cycling })).toBeChecked();
    expect(screen.getByLabelText(text.activity.fields.date)).toHaveValue("2026-12-13");
    expect(screen.getByLabelText(text.activity.fields.durationMinutes)).toHaveValue(75);
    expect(screen.getByLabelText(text.activity.fields.distanceKm)).toHaveValue(30.5);
    expect(screen.getByLabelText(text.activity.fields.elevationGainM)).toHaveValue(400);
    expect(screen.getByRole("radio", { name: "7", hidden: true })).toBeChecked();
    expect(screen.getByLabelText(text.activity.fields.notes)).toHaveValue("Windy");
    expect(
      screen.getByRole("checkbox", { name: text.activity.fields.onlyTotals, hidden: true }),
    ).toBeChecked();
  });

  it("pre-fills blanks for an activity with no optional values", () => {
    render(
      <ActivityForm
        action={vi.fn()}
        initial={{
          ...view,
          distanceKm: null,
          elevationGainM: null,
          effort: null,
          notes: null,
          onlyTotals: false,
        }}
        submitLabel="Save changes"
        continueLabel="Again"
      />,
    );
    expect(screen.getByLabelText(text.activity.fields.distanceKm)).toHaveValue(null);
    expect(screen.getByLabelText(text.activity.fields.notes)).toHaveValue("");
    expect(
      screen
        .getAllByRole("radio", { name: /^(?:[1-9]|10)$/, hidden: true })
        .some((r: HTMLElement) => (r as HTMLInputElement).checked),
    ).toBe(false);
    expect(
      screen.getByRole("checkbox", { name: text.activity.fields.onlyTotals, hidden: true }),
    ).not.toBeChecked();
  });
});

describe("delete confirmation", () => {
  it("AC-05 asks first and sends nothing until the member confirms", async () => {
    const action = vi.fn(async (): Promise<DeleteFormState> => ({ status: "idle" }));
    render(<DeleteActivity action={action} />);
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.delete }));
    const dialog = screen.getByRole("alertdialog", { name: text.activity.deleteQuestion });
    expect(dialog).toHaveAccessibleDescription(text.activity.deleteExplain);
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: text.activity.actions.confirmDelete }),
    );
    await waitFor(() => expect(action).toHaveBeenCalled());
    const sent = (action.mock.calls[0] as unknown as [DeleteFormState, FormData])[1];
    expect(sent.get("confirmed")).toBe("yes");
  });

  it("AC-05 keeping the activity closes the question without a request", async () => {
    const action = vi.fn(async (): Promise<DeleteFormState> => ({ status: "idle" }));
    render(<DeleteActivity action={action} />);
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.delete }));
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.keep }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("shows a friendly message when the delete fails", async () => {
    const action = vi.fn(async (): Promise<DeleteFormState> => ({ status: "unavailable" }));
    render(<DeleteActivity action={action} />);
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.delete }));
    await userEvent.click(
      screen.getByRole("button", { name: text.activity.actions.confirmDelete }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.activity.errors.unavailable),
    );
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.keep }));
    expect(screen.getByRole("alert")).toHaveTextContent(text.activity.errors.unavailable);
  });

  it("shows a not-found message when the activity is already gone", async () => {
    const action = vi.fn(async (): Promise<DeleteFormState> => ({ status: "not_found" }));
    render(<DeleteActivity action={action} />);
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.delete }));
    await userEvent.click(
      screen.getByRole("button", { name: text.activity.actions.confirmDelete }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.activity.errors.notFound),
    );
  });
});

describe("activity summary", () => {
  it("SC-010 renders notes containing markup as plain text", () => {
    const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const { container } = render(<ActivitySummary activity={{ ...view, notes: hostile }} />);
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(container.querySelector("img:not(.gw-astro-img), script")).toBeNull();
  });

  it("shows the key numbers, and the imported, estimated, and only-totals tags", () => {
    render(
      <ActivitySummary
        activity={{
          ...view,
          imported: true,
          effort: null,
          effortEstimated: true,
          onlyTotals: true,
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: text.activity.types.cycling })).toBeInTheDocument();
    expect(screen.getByText(/13 Dec 2026 · 75 min · 30\.5 km · 400 m ascent/)).toBeInTheDocument();
    expect(screen.getByText(text.activity.tags.imported)).toBeInTheDocument();
    expect(screen.getByText(text.activity.tags.estimated)).toBeInTheDocument();
    expect(screen.getByText(text.activity.tags.onlyTotals)).toBeInTheDocument();
  });

  it("shows only the numbers that exist and no tags for a plain manual activity", () => {
    render(
      <ActivitySummary
        activity={{
          ...view,
          distanceKm: null,
          elevationGainM: null,
          notes: null,
          onlyTotals: false,
        }}
      />,
    );
    expect(screen.getByText("13 Dec 2026 · 75 min")).toBeInTheDocument();
    expect(screen.queryByText(text.activity.tags.imported)).not.toBeInTheDocument();
    expect(screen.queryByText(text.activity.tags.estimated)).not.toBeInTheDocument();
  });
});

describe("message helpers", () => {
  it("formats dates as DD MMM YYYY and kilometres with one decimal", () => {
    expect(formatDate("2026-12-03")).toBe("03 Dec 2026");
    expect(formatDate("bad")).toBe("bad");
    expect(formatKm(5)).toBe("5.0");
    expect(formatKm(12.34)).toBe("12.3");
  });

  it("has a friendly message for every error code and field", () => {
    for (const field of [
      "date",
      "type",
      "durationMinutes",
      "distanceKm",
      "elevationGainM",
      "effort",
      "notes",
    ] as const) {
      for (const code of [
        "required",
        "invalid",
        "out_of_range",
        "too_long",
        "future_date",
      ] as const) {
        expect(fieldErrorMessage(field, code).length).toBeGreaterThan(0);
      }
    }
    expect(fieldErrorMessage("notes", "too_long")).toMatch(/500 characters/);
    expect(fieldErrorMessage("date", "out_of_range")).toBe(text.activity.errors.outOfRange);
  });

  it("FR-2.4 labels every activity type", () => {
    expect(Object.keys(text.activity.types).sort()).toEqual([...ACTIVITY_TYPES].sort());
  });
});
