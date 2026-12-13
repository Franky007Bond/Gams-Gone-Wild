// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GoalFormState, GoalProgress, GoalsView } from "@/domain/goals";
import { text } from "@/ui/text";
import { GoalCards, formatGoalValue } from "./GoalCards";
import { GoalForm } from "./GoalForm";
import { GoalManageList } from "./GoalManageList";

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

function goal(overrides: Partial<GoalProgress> = {}): GoalProgress {
  return {
    id: "g1",
    metric: "hours",
    paused: false,
    target: 4,
    current: 1,
    percent: 25,
    level: 0,
    ...overrides,
  };
}

function view(goals: GoalProgress[]): GoalsView {
  return { weekStart: "2026-12-14", weekEnd: "2026-12-20", goals };
}

describe("goal cards on the home screen (FR-4.16)", () => {
  it("shows value, unit, target, and a text percentage next to the bar", () => {
    render(
      <GoalCards
        view={view([
          goal(),
          goal({ id: "g2", metric: "distance", target: 20, current: 14.7, percent: 73 }),
          goal({ id: "g3", metric: "sessions", target: 3, current: 3, percent: 100, level: 2 }),
        ])}
      />,
    );
    expect(screen.getByText(/1 h of 4 h · 25% of your goal/)).toBeInTheDocument();
    expect(screen.getByText(/14.7 km of 20 km · 73% of your goal/)).toBeInTheDocument();
    expect(screen.getByText(/3 of 3 · 100% of your goal/)).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: /Progress for Hours/ });
    expect(bar).toHaveAttribute("value", "25");
    expect(screen.getByRole("link", { name: text.goals.manage })).toHaveAttribute("href", "/goals");
  });

  it("caps the bar at full when the goal is exceeded but still shows the real percentage", () => {
    render(<GoalCards view={view([goal({ current: 6, percent: 150, level: 3 })])} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "100");
    expect(screen.getByText(/150% of your goal/)).toBeInTheDocument();
  });

  it("AC-04 a goal far from its target shows only numbers, with no negative message", () => {
    const { container } = render(<GoalCards view={view([goal({ current: 0, percent: 0 })])} />);
    expect(screen.getByText(/0 h of 4 h · 0% of your goal/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      /missed|failed|behind|short|lazy|disappoint|guilt|should/i,
    );
  });

  it("marks a paused goal in words, not only by styling", () => {
    render(<GoalCards view={view([goal({ paused: true })])} />);
    expect(screen.getByText(text.goals.paused)).toBeInTheDocument();
    expect(screen.getByText(text.goals.pausedNote)).toBeInTheDocument();
  });

  it("invites the member to set a first goal, with Astro, when there is none", () => {
    render(<GoalCards view={view([])} />);
    expect(screen.getByText(text.goals.emptyHome)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: text.goals.setGoal })).toHaveAttribute(
      "href",
      "/goals",
    );
  });

  it("formats each metric with its unit", () => {
    expect(formatGoalValue("hours", 2.5)).toBe("2.5 h");
    expect(formatGoalValue("ascent", 800)).toBe("800 m");
    expect(formatGoalValue("distance", 12)).toBe("12 km");
    expect(formatGoalValue("sessions", 3)).toBe("3");
  });
});

describe("goal management list (FR-4.18)", () => {
  it("offers pause and remove for an active goal, and resume for a paused one, by name", () => {
    render(
      <GoalManageList
        goals={[goal(), goal({ id: "g2", metric: "sessions", paused: true })]}
        pauseAction={vi.fn()}
        removeAction={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Pause Hours" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Sessions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Hours" })).toBeInTheDocument();
    expect(screen.getByText(text.goals.paused)).toBeInTheDocument();
  });

  it("sends the goal id and the new pause state to the actions", async () => {
    const pause = vi.fn();
    const remove = vi.fn();
    render(<GoalManageList goals={[goal()]} pauseAction={pause} removeAction={remove} />);
    await userEvent.click(screen.getByRole("button", { name: "Pause Hours" }));
    await waitFor(() => expect(pause).toHaveBeenCalled());
    expect(pause.mock.calls[0]?.[0]).toBe("g1");
    expect((pause.mock.calls[0]?.[1] as FormData).get("paused")).toBe("yes");
    await userEvent.click(screen.getByRole("button", { name: "Remove Hours" }));
    await waitFor(() => expect(remove).toHaveBeenCalled());
    expect(remove.mock.calls[0]?.[0]).toBe("g1");
  });

  it("asks to resume a paused goal", async () => {
    const pause = vi.fn();
    render(
      <GoalManageList
        goals={[goal({ paused: true })]}
        pauseAction={pause}
        removeAction={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Resume Hours" }));
    await waitFor(() => expect(pause).toHaveBeenCalled());
    expect((pause.mock.calls[0]?.[1] as FormData).get("paused")).toBe("no");
  });
});

describe("goal form (FR-4.15)", () => {
  async function fillAndSave() {
    await userEvent.click(screen.getByRole("radio", { name: text.goals.metrics.ascent }));
    await userEvent.type(screen.getByLabelText(text.goals.form.target), "1500");
    await userEvent.click(screen.getByRole("button", { name: text.goals.form.save }));
  }

  it("offers exactly the four metrics", () => {
    render(<GoalForm action={vi.fn()} />);
    const radios = within(screen.getByRole("group", { name: text.goals.form.metric })).getAllByRole(
      "radio",
    );
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual([
      "hours",
      "ascent",
      "distance",
      "sessions",
    ]);
  });

  it("submits the chosen metric and target, then confirms", async () => {
    let submitted: FormData | undefined;
    const action = vi.fn(async (...args: [GoalFormState, FormData]): Promise<GoalFormState> => {
      submitted = args[1];
      return { status: "saved", goal: goal({ metric: "ascent" }) };
    });
    render(<GoalForm action={action} />);
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(text.goals.form.saved),
    );
    expect(submitted?.get("metric")).toBe("ascent");
    expect(submitted?.get("target")).toBe("1500");
  });

  it("shows field errors in words and keeps what was typed", async () => {
    const action = vi.fn(async (): Promise<GoalFormState> => ({
      status: "invalid",
      errors: { target: "out_of_range" },
      values: { metric: "ascent", target: "999999" },
    }));
    render(<GoalForm action={action} />);
    await fillAndSave();
    await waitFor(() => expect(screen.getByText(text.goals.errors.outOfRange)).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(text.goals.errors.form);
    expect(screen.getByLabelText(text.goals.form.target)).toHaveValue(999999);
    expect(screen.getByLabelText(text.goals.form.target)).toHaveAttribute("aria-invalid", "true");
  });

  it("explains a missing metric or an invalid target, and reports unavailable calmly", async () => {
    const invalid = vi.fn(async (): Promise<GoalFormState> => ({
      status: "invalid",
      errors: { metric: "required", target: "invalid" },
      values: {},
    }));
    const { unmount } = render(<GoalForm action={invalid} />);
    await fillAndSave();
    await waitFor(() => expect(screen.getByText(text.goals.errors.required)).toBeInTheDocument());
    expect(screen.getByText(text.goals.errors.invalid)).toBeInTheDocument();
    unmount();

    const down = vi.fn(async (): Promise<GoalFormState> => ({
      status: "unavailable",
      values: { metric: "ascent", target: "1500" },
    }));
    render(<GoalForm action={down} />);
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.goals.errors.unavailable),
    );
  });
});
