// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAnalysis, type GroupWeekAverage, type TrainingSession } from "@/domain/training";
import { text } from "@/ui/text";
import { Analysis } from "./Analysis";
import { ComparisonToggle } from "./ComparisonToggle";
import { RangeControls } from "./RangeControls";

// The chart adapter wraps Recharts, which needs layout that jsdom lacks. Its labelled values are
// what the tests check, so the adapter is replaced by the same text output.
vi.mock("@/ui/charts/BarSeriesChart", () => ({
  BarSeriesChart: ({
    title,
    points,
  }: {
    title: string;
    points: { label: string; valueText: string }[];
  }) => (
    <figure>
      <figcaption>{title}</figcaption>
      <ul>
        {points.map((p) => (
          <li key={p.label}>
            {p.label}: {p.valueText}
          </li>
        ))}
      </ul>
    </figure>
  ),
}));

afterEach(cleanup);

const TODAY = "2026-12-16";

function session(date: string, minutes: number, extra: Partial<TrainingSession> = {}) {
  return {
    date,
    type: "hiking_walking",
    durationMinutes: minutes,
    distanceKm: 6.5,
    elevationGainM: 420,
    effortForLoad: 1,
    effortEstimated: false,
    ...extra,
  } satisfies TrainingSession;
}

function view(
  sessions: TrainingSession[],
  range: "7d" | "4w" | "all" = "7d",
  groupAverages: GroupWeekAverage[] | null = null,
) {
  return buildAnalysis({ sessions, range, today: TODAY, groupAverages });
}

/** The value shown under a metric label (the first match is the metrics card, not a chart title). */
function metric(label: string): HTMLElement {
  const value = screen.getAllByText(label)[0]?.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`no value for ${label}`);
  return value;
}

describe("Analysis", () => {
  it("AC-01 shows sessions, time, distance, ascent, bars, and shares as text", () => {
    render(<Analysis view={view([session("2026-12-15", 90)])} />);
    expect(metric(text.progress.metrics.sessions)).toHaveTextContent("1");
    expect(metric(text.progress.metrics.time)).toHaveTextContent("1 h 30 min");
    expect(metric(text.progress.metrics.distance)).toHaveTextContent("6.5 km");
    expect(metric(text.progress.metrics.ascent)).toHaveTextContent("420 m");
    expect(screen.getByText(/15: 1 h 30 min$/)).toBeInTheDocument();
    expect(screen.getByText(/100% of training time/)).toBeInTheDocument();
    expect(screen.getByText(text.activity.types.hiking_walking)).toBeInTheDocument();
  });

  it("shows weekly bars for the longer ranges", () => {
    render(<Analysis view={view([session("2026-12-15", 60)], "4w")} />);
    expect(screen.getByText("14–20 Dec: 1 h")).toBeInTheDocument();
  });

  it("labels the since-the-start bars from the first activity to today", () => {
    render(<Analysis view={view([session("2026-12-15", 60)], "all")} />);
    expect(screen.getByText("15–16 Dec: 1 h")).toBeInTheDocument();
  });

  it("AC-02 shows the load label with the baseline and weeks used", () => {
    render(<Analysis view={view([session("2026-12-08", 100), session("2026-12-15", 100)])} />);
    expect(screen.getByText(text.progress.load.labels.steady)).toBeInTheDocument();
    expect(screen.getByText(/100% of your usual week/)).toBeInTheDocument();
    expect(screen.getByText(/previous 1 week\b/)).toBeInTheDocument();
  });

  it("uses the plural for several previous weeks and flags estimated effort", () => {
    render(
      <Analysis
        view={view([
          session("2026-12-01", 100, { effortEstimated: true }),
          session("2026-12-15", 100),
        ])}
      />,
    );
    expect(screen.getByText(/previous 2 weeks/)).toBeInTheDocument();
    expect(screen.getByText(text.progress.load.estimated)).toBeInTheDocument();
  });

  it("AC-03 shows the gentle and the strong hint with the rule-of-thumb disclaimer", () => {
    const { unmount } = render(
      <Analysis view={view([session("2026-12-08", 100), session("2026-12-15", 140)])} />,
    );
    expect(screen.getByText(text.progress.trend.gentle)).toBeInTheDocument();
    expect(screen.getByText(text.progress.trend.disclaimer)).toBeInTheDocument();
    unmount();
    render(<Analysis view={view([session("2026-12-08", 100), session("2026-12-15", 200)])} />);
    expect(screen.getByText(text.progress.trend.strong)).toBeInTheDocument();
    expect(screen.getByText(text.progress.trend.disclaimer)).toBeInTheDocument();
  });

  it("AC-03 the hints make no medical claim", () => {
    const wording = [text.progress.trend.gentle, text.progress.trend.strong].join(" ");
    expect(wording).not.toMatch(/injur|risk|doctor|diagnos|treat|disease|danger|overtrain/i);
  });

  it("AC-04 a decline shows no hint and no negative wording", () => {
    render(<Analysis view={view([session("2026-12-08", 400), session("2026-12-15", 100)])} />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.getByText(text.progress.comments.light)).toBeInTheDocument();
    const wording = JSON.stringify(text.progress);
    expect(wording).not.toMatch(/\b(failed|lazy|worse|bad|behind|slacking|should have|guilt)\b/i);
  });

  it("AC-04 no data shows the Astro empty state instead of charts", () => {
    render(<Analysis view={view([], "4w")} />);
    expect(screen.getByText(text.progress.empty.no_activities)).toBeInTheDocument();
    expect(screen.queryByText(text.progress.charts.time)).not.toBeInTheDocument();
    expect(screen.getByText(text.progress.comments.first_week)).toBeInTheDocument();
  });

  it("AC-04 data only outside the range shows the quiet-stretch state", () => {
    render(<Analysis view={view([session("2026-10-01", 60)], "7d")} />);
    expect(screen.getByText(text.progress.empty.none_in_range)).toBeInTheDocument();
  });

  it("AC-05 shows own weekly totals next to the group average, and no individual", () => {
    const average: GroupWeekAverage = {
      weekStart: "2026-12-14",
      minutes: 120,
      distanceKm: 9,
      ascentM: 500,
      load: 600,
    };
    render(<Analysis view={view([session("2026-12-15", 60)], "7d", [average])} />);
    const section = screen.getByRole("region", { name: text.progress.comparison.title });
    expect(within(section).getAllByText(/ · You/)).toHaveLength(2);
    expect(within(section).getAllByText(/ · Group average/)).toHaveLength(2);
    expect(within(section).getByText("2 h")).toBeInTheDocument();
    // The earlier week has no shareable average and says so without naming anyone.
    expect(within(section).getByText(text.progress.comparison.noAverage)).toBeInTheDocument();
  });

  it("AC-05 says so when no week has a shareable average", () => {
    render(<Analysis view={view([session("2026-12-15", 60)], "7d", [])} />);
    expect(screen.getByText(text.progress.comparison.none)).toBeInTheDocument();
  });

  it("does not render the comparison when it is off", () => {
    render(<Analysis view={view([session("2026-12-15", 60)])} />);
    expect(screen.queryByText(text.progress.comparison.title)).not.toBeInTheDocument();
  });
});

describe("RangeControls", () => {
  it("links the three ranges and marks the current one", () => {
    render(<RangeControls current="4w" />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/progress?range=7d",
      "/progress?range=4w",
      "/progress?range=all",
    ]);
    expect(screen.getByRole("link", { name: text.progress.ranges["4w"] })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: text.progress.ranges.all })).not.toHaveAttribute(
      "aria-current",
    );
  });
});

describe("ComparisonToggle", () => {
  it("reflects the setting and explains the comparison is off", () => {
    render(<ComparisonToggle enabled={false} action={async () => {}} />);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByText(text.progress.comparison.off)).toBeInTheDocument();
  });

  it("is checked when on", () => {
    render(<ComparisonToggle enabled action={async () => {}} />);
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.queryByText(text.progress.comparison.off)).not.toBeInTheDocument();
  });
});
