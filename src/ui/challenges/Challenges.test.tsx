// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChallengeFormState, ChallengesView, ChallengeView } from "@/domain/challenges";
import { text } from "@/ui/text";
import { ChallengeCard, ChallengeHistory } from "./ChallengeCards";
import { ChallengeForm } from "./ChallengeForm";

afterEach(cleanup);

function challenge(overrides: Partial<ChallengeView> = {}): ChallengeView {
  return {
    id: "c1",
    metric: "ascent",
    target: 10000,
    current: 2500,
    percent: 25,
    reached: false,
    periodStart: "2026-12-01",
    periodEnd: "2027-01-31",
    periodOver: false,
    status: "active",
    ...overrides,
  };
}

const none: ChallengesView = { active: null, history: [] };

describe("active challenge card (FR-4.21)", () => {
  it("shows the group's progress as a bar and as text, with the period", () => {
    render(<ChallengeCard view={{ ...none, active: challenge() }} />);
    const bar = screen.getByRole("progressbar", { name: `${text.challenge.progressLabel} Ascent` });
    expect(bar).toHaveAttribute("value", "25");
    expect(screen.getByText(/2500 m of 10000 m · 25% of the target/)).toBeInTheDocument();
    expect(screen.getByText(/From 2026-12-01 to 2027-01-31/)).toBeInTheDocument();
  });

  it("uses plain numbers for sessions and hours", () => {
    render(
      <ChallengeCard
        view={{ ...none, active: challenge({ metric: "sessions", target: 40, current: 10 }) }}
      />,
    );
    expect(screen.getByText(/10 of 40 · 25%/)).toBeInTheDocument();
    cleanup();
    render(
      <ChallengeCard
        view={{ ...none, active: challenge({ metric: "time", target: 100, current: 5.5 }) }}
      />,
    );
    expect(screen.getByText(/5.5 h of 100 h/)).toBeInTheDocument();
  });

  it("AC-04 celebrates a reached target and caps the bar at 100", () => {
    render(
      <ChallengeCard view={{ ...none, active: challenge({ percent: 130, reached: true }) }} />,
    );
    expect(screen.getByText(text.challenge.reached)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "100");
  });

  it("explains an ended period without judging it", () => {
    render(<ChallengeCard view={{ ...none, active: challenge({ periodOver: true }) }} />);
    expect(screen.getByText(text.challenge.periodOver)).toBeInTheDocument();
  });

  it("shows a friendly invitation when no challenge is active", () => {
    render(<ChallengeCard view={none} />);
    expect(screen.getByText(text.challenge.homeEmpty)).toBeInTheDocument();
  });
});

describe("challenge history (FR-4.24)", () => {
  it("lists ended challenges, saying which reached their target", () => {
    render(
      <ChallengeHistory
        history={[
          challenge({ id: "h1", status: "ended", reached: true }),
          challenge({ id: "h2", status: "ended", metric: "sessions", target: 30, current: 12 }),
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText(/Reached/)).toBeInTheDocument();
    expect(within(items[1]!).getByText(/Ended/)).toBeInTheDocument();
  });

  it("says so when there is no history yet", () => {
    render(<ChallengeHistory history={[]} />);
    expect(screen.getByText(text.challenge.historyEmpty)).toBeInTheDocument();
  });
});

describe("challenge form (FR-4.20, FR-4.23)", () => {
  const f = text.challenge.admin.form;

  async function fillAndSave() {
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: text.challenge.metrics.ascent }));
    await user.type(screen.getByLabelText(f.target), "10000");
    await user.type(screen.getByLabelText(f.periodStart), "2026-12-14");
    await user.type(screen.getByLabelText(f.periodEnd), "2027-01-31");
    await user.click(screen.getByRole("button", { name: f.save }));
  }

  it("offers the four metrics", () => {
    render(<ChallengeForm action={vi.fn()} />);
    const radios = within(screen.getByRole("group", { name: f.metric })).getAllByRole("radio");
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual([
      "ascent",
      "time",
      "distance",
      "sessions",
    ]);
  });

  it("submits only the four named fields, then confirms", async () => {
    let submitted: FormData | undefined;
    const action = vi.fn(
      async (...args: [ChallengeFormState, FormData]): Promise<ChallengeFormState> => {
        submitted = args[1];
        return { status: "saved", challenge: challenge() };
      },
    );
    render(<ChallengeForm action={action} />);
    await fillAndSave();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(f.saved));
    expect(submitted?.get("metric")).toBe("ascent");
    expect(submitted?.get("target")).toBe("10000");
    expect(submitted?.get("periodStart")).toBe("2026-12-14");
    expect(submitted?.get("periodEnd")).toBe("2027-01-31");
  });

  it("shows field errors in words and keeps what was typed", async () => {
    const action = vi.fn(async (): Promise<ChallengeFormState> => ({
      status: "invalid",
      errors: { target: "out_of_range", periodEnd: "invalid" },
      values: { metric: "ascent", target: "999999999", periodStart: "2026-12-14", periodEnd: "" },
    }));
    render(<ChallengeForm action={action} />);
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getByText(text.challenge.errors.outOfRange)).toBeInTheDocument(),
    );
    expect(screen.getByText(text.challenge.errors.invalid)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(text.challenge.errors.form);
    expect(screen.getByLabelText(f.target)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(f.periodStart)).toHaveValue("2026-12-14");
  });

  it("explains a missing metric, a refusal for a non-Organizer, and an outage calmly", async () => {
    const invalid = vi.fn(async (): Promise<ChallengeFormState> => ({
      status: "invalid",
      errors: { metric: "required", target: "required" },
      values: {},
    }));
    const first = render(<ChallengeForm action={invalid} />);
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getAllByText(text.challenge.errors.required)).toHaveLength(2),
    );
    first.unmount();

    const forbidden = vi.fn(async (): Promise<ChallengeFormState> => ({
      status: "forbidden",
      values: {},
    }));
    const second = render(<ChallengeForm action={forbidden} />);
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.challenge.admin.forbidden),
    );
    second.unmount();

    const down = vi.fn(async (): Promise<ChallengeFormState> => ({
      status: "unavailable",
      values: {},
    }));
    render(<ChallengeForm action={down} />);
    await fillAndSave();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.challenge.errors.unavailable),
    );
    // Three complete fill-and-save flows in one test: slower than the 5 s default on a busy runner.
  }, 20_000);
});
