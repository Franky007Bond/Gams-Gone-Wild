// @vitest-environment jsdom
// REQ-009 tests. Names carry the acceptance criterion (AC-01..AC-04) they verify.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImportFormState } from "@/domain/activity";
import { IMPORT_MAX_BYTES } from "@/import/reader";
import { text } from "@/ui/text";
import { ImportFlow } from "./ImportFlow";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// A GPX file with a track, heart-rate samples, and extra raw fields. None of it may leave the
// device; only the summary the reader extracts is allowed to reach the form.
const GPX = `<?xml version="1.0"?>
<gpx version="1.1" creator="Garmin" xmlns="http://www.topografix.com/GPX/1/1"
 xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk><name>SECRET-TRACK-NAME</name><type>running</type><trkseg>
    <trkpt lat="48.0" lon="11.0"><ele>500</ele><time>2026-12-01T06:00:00Z</time>
      <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>151</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
    <trkpt lat="48.01" lon="11.0"><ele>540</ele><time>2026-12-01T06:30:00Z</time>
      <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>160</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
  </trkseg></trk>
</gpx>`;

/** A File whose text() always works, whatever the test DOM provides. */
function fileOf(content: string, name = "run.gpx", size?: number): File {
  const file = new File([content], name);
  Object.defineProperty(file, "text", { value: vi.fn(async () => content) });
  if (size !== undefined) Object.defineProperty(file, "size", { value: size });
  return file;
}

type ActionFn = (previous: ImportFormState, form: FormData) => Promise<ImportFormState>;

const idleAction = async (): Promise<ImportFormState> => ({ status: "idle" });

function setup(importAction = vi.fn<ActionFn>(idleAction)) {
  const manualAction = vi.fn<ActionFn>(idleAction);
  const utils = render(<ImportFlow manualAction={manualAction} importAction={importAction} />);
  const picker = () => utils.container.querySelector<HTMLInputElement>('input[type="file"]')!;
  return { manualAction, importAction, picker };
}

describe("REQ-009 import review (AC-01, AC-02)", () => {
  it("AC-01 shows the extracted date, type, duration, distance, and ascent, all editable", async () => {
    const { picker } = setup();
    await userEvent.upload(picker(), fileOf(GPX));

    expect(await screen.findByRole("heading", { name: text.import.reviewTitle })).toBeTruthy();
    expect((screen.getByLabelText(text.activity.fields.date) as HTMLInputElement).value).toBe(
      "2026-12-01",
    );
    expect(
      (screen.getByRole("radio", { name: text.activity.types.running }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    const duration = screen.getByLabelText(
      text.activity.fields.durationMinutes,
    ) as HTMLInputElement;
    expect(duration.value).toBe("30");
    expect((screen.getByLabelText(text.activity.fields.distanceKm) as HTMLInputElement).value).toBe(
      "1.1",
    );
    expect(
      (screen.getByLabelText(text.activity.fields.elevationGainM) as HTMLInputElement).value,
    ).toBe("40");

    await userEvent.clear(duration);
    await userEvent.type(duration, "45");
    expect(duration.value).toBe("45");
  });

  it("AC-02 sends member-entered effort and notes with the corrected values", async () => {
    const { picker, importAction } = setup();
    await userEvent.upload(picker(), fileOf(GPX));
    await screen.findByRole("heading", { name: text.import.reviewTitle });

    await userEvent.click(screen.getByRole("radio", { name: "7" }));
    await userEvent.type(screen.getByLabelText(text.activity.fields.notes), "Great views");
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.save }));

    await waitFor(() => expect(importAction).toHaveBeenCalledTimes(1));
    const form = importAction.mock.calls[0]![1];
    expect(form.get("effort")).toBe("7");
    expect(form.get("notes")).toBe("Great views");
    expect(form.get("durationMinutes")).toBe("30");
  });

  it("AC-02 tells the member which values the file did not give", async () => {
    const tcx = `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
      <Activities><Activity Sport="Biking"><Id>2026-12-02T08:00:00Z</Id>
      <Lap StartTime="2026-12-02T08:00:00Z"><TotalTimeSeconds>3600</TotalTimeSeconds></Lap></Activity></Activities></TrainingCenterDatabase>`;
    const { picker } = setup();
    await userEvent.upload(picker(), fileOf(tcx, "ride.tcx"));
    const notice = await screen.findByText(/did not include/);
    expect(notice.textContent).toContain(text.activity.fields.distanceKm.toLowerCase());
    expect(notice.textContent).not.toContain(text.activity.fields.durationMinutes.toLowerCase());
  });

  it("AC-03 shows the possible-duplicate warning before saving and saves only on confirmation", async () => {
    const importAction = vi.fn<ActionFn>().mockImplementation(async (_previous, form) =>
      form.get("confirmDuplicate") === "yes"
        ? { status: "idle" }
        : {
            status: "possible_duplicate",
            values: { date: "2026-12-01", type: "running", durationMinutes: "30" },
          },
    );
    const { picker } = setup(importAction);
    await userEvent.upload(picker(), fileOf(GPX));
    await screen.findByRole("heading", { name: text.import.reviewTitle });
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.save }));

    expect((await screen.findByRole("alert")).textContent).toBe(text.import.duplicate);
    expect(
      (screen.getByLabelText(text.activity.fields.durationMinutes) as HTMLInputElement).value,
    ).toBe("30");
    await userEvent.click(screen.getByRole("button", { name: text.import.saveAnyway }));
    await waitFor(() => expect(importAction).toHaveBeenCalledTimes(2));
    expect(importAction.mock.calls[1]![1].get("confirmDuplicate")).toBe("yes");
  });
});

describe("REQ-009 safe failure (AC-04)", () => {
  it("AC-04 shows a friendly Astro message and keeps manual entry for an unparseable file", async () => {
    const { picker, manualAction } = setup();
    await userEvent.upload(picker(), fileOf("this is not xml <<<", "junk.gpx"));
    expect(await screen.findByText(text.import.failures.unreadable)).toBeTruthy();
    expect(screen.getByRole("heading", { name: text.import.manualTitle })).toBeTruthy();
    expect(screen.getByLabelText(text.activity.fields.durationMinutes)).toBeTruthy();
    expect(manualAction).not.toHaveBeenCalled();
  });

  it("AC-04 refuses an oversized file without reading it", async () => {
    const { picker } = setup();
    const big = fileOf(GPX, "big.gpx", IMPORT_MAX_BYTES + 1);
    await userEvent.upload(picker(), big);
    expect(await screen.findByText(text.import.failures.too_large)).toBeTruthy();
    expect(big.text).not.toHaveBeenCalled();
  });

  it("AC-04 shows the no-usable-data message for a file with nothing in it", async () => {
    const { picker } = setup();
    await userEvent.upload(
      picker(),
      fileOf(`<gpx xmlns="http://www.topografix.com/GPX/1/1"></gpx>`, "empty.gpx"),
    );
    expect(await screen.findByText(text.import.failures.no_usable_data)).toBeTruthy();
  });

  it("AC-04 sends no file data anywhere while importing, failing, or saving", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const beacon = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
    const { picker, importAction } = setup();

    await userEvent.upload(picker(), fileOf("not xml", "bad.gpx"));
    await screen.findByText(text.import.failures.unreadable);
    await userEvent.upload(picker(), fileOf(GPX));
    await screen.findByRole("heading", { name: text.import.reviewTitle });
    await userEvent.click(screen.getByRole("button", { name: text.activity.actions.save }));
    await waitFor(() => expect(importAction).toHaveBeenCalled());

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    // SC-005: only the supported summary fields, effort, and notes are in the saved form.
    const keys = [...importAction.mock.calls[0]![1].keys()].filter(
      (key) => !key.startsWith("$ACTION"),
    );
    const allowed = [
      "type",
      "date",
      "durationMinutes",
      "distanceKm",
      "elevationGainM",
      "effort",
      "notes",
      "onlyTotals",
    ];
    for (const key of keys) expect(allowed).toContain(key);
    const everything = JSON.stringify(
      [...importAction.mock.calls[0]![1].entries()].map(([, value]) => String(value)),
    );
    expect(everything).not.toContain("SECRET-TRACK-NAME");
    expect(everything).not.toContain("151");
  });

  it("AC-04 returns to the start so another file can be chosen", async () => {
    const { picker } = setup();
    await userEvent.upload(picker(), fileOf(GPX));
    await userEvent.click(await screen.findByRole("button", { name: text.import.chooseAnother }));
    expect(screen.getByRole("heading", { name: text.import.title })).toBeTruthy();
  });
});

describe("REQ-009 Garmin help card (FR-3.9)", () => {
  it("explains the three export steps", () => {
    setup();
    expect(screen.getByText(text.import.help.title)).toBeTruthy();
    for (const step of text.import.help.steps) expect(screen.getByText(step)).toBeTruthy();
    expect(text.import.help.steps.join(" ")).toMatch(/gear icon/);
    expect(text.import.help.steps.join(" ")).toMatch(/Export to GPX or Export to TCX/);
  });

  it("accepts a dropped file on desktop (FR-3.1)", async () => {
    const { container } = render(
      <ImportFlow
        manualAction={vi.fn()}
        importAction={vi.fn(async () => ({ status: "idle" as const }))}
      />,
    );
    const zone = container.querySelector(".gw-dropzone")!;
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.dragOver(zone);
    expect(zone.getAttribute("data-dragging")).not.toBeNull();
    fireEvent.drop(zone, { dataTransfer: { files: [fileOf(GPX)] } });
    expect(await screen.findByRole("heading", { name: text.import.reviewTitle })).toBeTruthy();
  });
});

describe("REQ-019 FR-13.1 a file that cannot be read is counted without its content", () => {
  it("calls the error hook with no argument for an unreadable file, and not for a good one", async () => {
    const onImportError = vi.fn();
    const { container } = render(
      <ImportFlow
        manualAction={vi.fn()}
        importAction={vi.fn(async () => ({ status: "idle" as const }))}
        onImportError={onImportError}
      />,
    );
    const picker = () => container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(picker(), fileOf(GPX));
    expect(await screen.findByRole("heading", { name: text.import.reviewTitle })).toBeTruthy();
    expect(onImportError).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: text.import.chooseAnother }));
    await userEvent.upload(picker(), fileOf("this is not xml <<<", "SECRET-NAME.gpx"));
    expect(await screen.findByText(text.import.failures.unreadable)).toBeTruthy();
    expect(onImportError).toHaveBeenCalledTimes(1);
    expect(onImportError).toHaveBeenCalledWith();
  });

  it("a hook that throws or rejects does not change what the member sees", async () => {
    for (const hook of [
      () => {
        throw new Error("down");
      },
      async () => {
        throw new Error("down");
      },
    ]) {
      const { container, unmount } = render(
        <ImportFlow
          manualAction={vi.fn()}
          importAction={vi.fn(async () => ({ status: "idle" as const }))}
          onImportError={hook}
        />,
      );
      await userEvent.upload(
        container.querySelector<HTMLInputElement>('input[type="file"]')!,
        fileOf("this is not xml <<<", "junk.gpx"),
      );
      expect(await screen.findByText(text.import.failures.unreadable)).toBeTruthy();
      unmount();
    }
  });
});
