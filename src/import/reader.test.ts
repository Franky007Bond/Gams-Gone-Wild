// @vitest-environment jsdom
// REQ-008 tests. Names carry the acceptance criterion (AC-01..AC-04) they verify.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_TYPES } from "@/domain/activity-types";
import { mapActivityLabel } from "./activity-label";
import {
  IMPORT_MAX_BYTES,
  parseImportText,
  readImportFile,
  summaryToFormValues,
  type ImportSummary,
} from "./reader";

const GPX = (type: string, extra = "") => `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Garmin Connect" xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata><time>2026-12-01T06:00:00.000Z</time></metadata>
  <trk><name>Morning</name><type>${type}</type>
    <trkseg>
      <trkpt lat="47.0000" lon="11.0000"><ele>1000.0</ele><time>2026-12-01T06:30:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>151</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="47.0100" lon="11.0000"><ele>1050.0</ele><time>2026-12-01T06:40:00Z</time></trkpt>
      <trkpt lat="47.0200" lon="11.0000"><ele>1040.0</ele><time>2026-12-01T07:00:00Z</time></trkpt>
      <trkpt lat="47.0300" lon="11.0000"><ele>1100.0</ele><time>2026-12-01T07:30:00Z</time></trkpt>
    </trkseg>
  </trk>${extra}
</gpx>`;

const TCX = (sport: string, laps = defaultLaps) => `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities><Activity Sport="${sport}"><Id>2026-12-02T08:00:00Z</Id>${laps}</Activity></Activities>
</TrainingCenterDatabase>`;

const defaultLaps = `
  <Lap StartTime="2026-12-02T08:00:00Z"><TotalTimeSeconds>1800</TotalTimeSeconds><DistanceMeters>5000.5</DistanceMeters>
    <AverageHeartRateBpm><Value>140</Value></AverageHeartRateBpm>
    <Track>
      <Trackpoint><Time>2026-12-02T08:00:00Z</Time><AltitudeMeters>500</AltitudeMeters><HeartRateBpm><Value>120</Value></HeartRateBpm></Trackpoint>
      <Trackpoint><Time>2026-12-02T08:10:00Z</Time><AltitudeMeters>530</AltitudeMeters></Trackpoint>
      <Trackpoint><Time>2026-12-02T08:20:00Z</Time><AltitudeMeters>520</AltitudeMeters></Trackpoint>
    </Track></Lap>
  <Lap StartTime="2026-12-02T08:30:00Z"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>1000</DistanceMeters>
    <Track><Trackpoint><AltitudeMeters>560</AltitudeMeters></Trackpoint></Track></Lap>`;

function ok(content: string): ImportSummary {
  const result = parseImportText(content);
  if (!result.ok) throw new Error(`expected a summary, got ${result.reason}`);
  return result.summary;
}

const failureOf = (content: string) => {
  const result = parseImportText(content);
  return result.ok ? "ok" : result.reason;
};

afterEach(() => vi.unstubAllGlobals());

describe("AC-01: a valid GPX or TCX under 20 MB yields an editable summary", () => {
  it("returns date, type, duration, distance, and ascent from a GPX file", () => {
    const summary = ok(GPX("running"));
    expect(summary).toEqual({
      date: "2026-12-01",
      type: "running",
      durationMinutes: 60,
      distanceKm: 3.3,
      elevationGainM: 110,
    });
  });

  it("returns the same fields from a TCX file, summing laps", () => {
    expect(ok(TCX("Running"))).toEqual({
      date: "2026-12-02",
      type: "running",
      durationMinutes: 40,
      distanceKm: 6.0,
      elevationGainM: 70,
    });
  });

  it("dates a GPX file by its metadata time when no track point has a time", () => {
    const content = GPX("hiking").replace(/<time>2026-12-01T0[67]:[0-9]0:00Z<\/time>/g, "");
    expect(ok(content).date).toBe("2026-12-01");
  });

  it("dates a TCX file by its activity id when a lap has no start time", () => {
    const content = TCX("Biking").replace(/ StartTime="[^"]*"/g, "");
    expect(ok(content).date).toBe("2026-12-02");
  });

  it("reads prefixed namespaces", () => {
    const content = `<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:type>cycling</g:type>
      <g:trkseg><g:trkpt lat="1" lon="1"><g:time>2026-01-05T10:00:00Z</g:time></g:trkpt>
      <g:trkpt lat="1" lon="1.01"><g:time>2026-01-05T10:10:30Z</g:time></g:trkpt></g:trkseg></g:trk></g:gpx>`;
    expect(ok(content)).toEqual({
      date: "2026-01-05",
      type: "cycling",
      durationMinutes: 11,
      distanceKm: 1.1,
      elevationGainM: null,
    });
  });

  it("leaves values the file does not state empty for the member to fill in", () => {
    const content = `<gpx><trk><trkseg><trkpt lat="1" lon="1"><time>2026-03-03T10:00:00Z</time></trkpt></trkseg></trk></gpx>`;
    expect(ok(content)).toEqual({
      date: "2026-03-03",
      type: "other",
      durationMinutes: null,
      distanceKm: null,
      elevationGainM: null,
    });
  });

  it("rounds a short duration up to one minute and keeps the distance to one decimal", () => {
    const summary = ok(
      TCX(
        "Running",
        `<Lap><TotalTimeSeconds>10</TotalTimeSeconds><DistanceMeters>149</DistanceMeters></Lap>`,
      ),
    );
    expect(summary.durationMinutes).toBe(1);
    expect(summary.distanceKm).toBe(0.1);
  });

  it("ignores track points with a bad position, time, or elevation", () => {
    const content = `<gpx><trk><trkseg>
      <trkpt lat="1" lon="1"><ele>abc</ele><time>not a time</time></trkpt>
      <trkpt lat="95" lon="1"><ele>10</ele></trkpt>
      <trkpt lat="1" lon="200"><ele>20</ele></trkpt>
      <trkpt lat="x" lon="1"><ele>1e999</ele></trkpt>
      <trkpt lat="1" lon="1"/>
      </trkseg></trk></gpx>`;
    // Only the one readable elevation pair counts; the bad positions, times, and values add nothing.
    expect(ok(content)).toEqual({
      date: null,
      type: "other",
      durationMinutes: null,
      distanceKm: null,
      elevationGainM: 10,
    });
  });

  it("does not join two track segments into one distance", () => {
    const content = `<gpx><trk><trkseg><trkpt lat="1" lon="1"/></trkseg><trkseg><trkpt lat="2" lon="2"/></trkseg></trk>
      <metadata><time>2026-02-02T00:00:00Z</time></metadata></gpx>`;
    expect(ok(content).distanceKm).toBeNull();
  });

  it("returns values as editable form text", () => {
    expect(summaryToFormValues(ok(GPX("running")))).toEqual({
      type: "running",
      date: "2026-12-01",
      durationMinutes: "60",
      distanceKm: "3.3",
      elevationGainM: "110",
    });
    expect(
      summaryToFormValues({
        date: null,
        type: "other",
        durationMinutes: null,
        distanceKm: null,
        elevationGainM: null,
      }),
    ).toEqual({ type: "other" });
  });

  it("drops values outside the range the activity rules accept", () => {
    const summary = ok(
      TCX(
        "Running",
        `<Lap StartTime="2026-12-02T08:00:00Z"><TotalTimeSeconds>99999999</TotalTimeSeconds><DistanceMeters>99999999999</DistanceMeters></Lap>`,
      ),
    );
    expect(summary.durationMinutes).toBeNull();
    expect(summary.distanceKm).toBeNull();
    const negative = ok(
      TCX(
        "Running",
        `<Lap StartTime="2026-12-02T08:00:00Z"><TotalTimeSeconds>-5</TotalTimeSeconds><DistanceMeters>-3000</DistanceMeters></Lap>`,
      ),
    );
    expect(negative.durationMinutes).toBeNull();
    expect(negative.distanceKm).toBeNull();
    const climb = ok(
      TCX(
        "Running",
        `<Lap StartTime="2026-12-02T08:00:00Z"><Track><Trackpoint><AltitudeMeters>0</AltitudeMeters></Trackpoint><Trackpoint><AltitudeMeters>90000</AltitudeMeters></Trackpoint></Track></Lap>`,
      ),
    );
    expect(climb.elevationGainM).toBeNull();
  });
});

describe("AC-02: every FR-3.13 label maps case-insensitively; unknown or missing maps to other", () => {
  const cases: Array<[string, string]> = [
    ["Running", "running"],
    ["RUNNING", "running"],
    ["trail_running", "running"],
    ["Biking", "cycling"],
    ["cycling", "cycling"],
    ["Road_Biking", "cycling"],
    ["hiking", "hiking_walking"],
    ["Walking", "hiking_walking"],
    ["stair_climbing", "stair_vertical"],
    ["Stair", "stair_vertical"],
    ["strength_training", "strength"],
    ["Yoga", "mobility_yoga"],
    ["PILATES", "mobility_yoga"],
    ["Other", "other"],
    ["swimming", "other"],
    ["", "other"],
  ];

  it.each(cases)("maps %s to %s", (label, expected) => {
    expect(mapActivityLabel(label)).toBe(expected);
  });

  it("maps a missing label to other and only ever returns a known activity type", () => {
    expect(mapActivityLabel(null)).toBe("other");
    expect(mapActivityLabel(undefined)).toBe("other");
    for (const [label] of cases) expect(ACTIVITY_TYPES).toContain(mapActivityLabel(label));
  });

  it("applies the mapping to GPX types and TCX sports, and to a file with no label", () => {
    expect(ok(GPX("YOGA")).type).toBe("mobility_yoga");
    expect(ok(TCX("Biking")).type).toBe("cycling");
    expect(ok(TCX("Other")).type).toBe("other");
    expect(ok(GPX("unknown_sport")).type).toBe("other");
    expect(ok(GPX("").replace("<type></type>", "")).type).toBe("other");
    const noTrack = `<gpx><metadata><time>2026-05-05T05:00:00Z</time></metadata><trk><trkseg><trkpt lat="1" lon="1"><ele>5</ele></trkpt><trkpt lat="1" lon="1"><ele>9</ele></trkpt></trkseg></trk></gpx>`;
    expect(ok(noTrack).type).toBe("other");
    expect(ok(`<gpx><metadata><time>2026-05-05T05:00:00Z</time></metadata></gpx>`).type).toBe(
      "other",
    );
  });
});

describe("AC-03: only permitted summary values are emitted; raw data is discarded", () => {
  const hostile = GPX(
    "running",
    `<wpt lat="1" lon="1"><name>&lt;script&gt;alert(1)&lt;/script&gt;</name></wpt>
     <extensions><note><![CDATA[<img src=x onerror=alert(1)>]]></note><script xmlns="http://www.w3.org/1999/xhtml">alert(1)</script></extensions>`,
  );

  it("emits exactly the permitted keys with no strings from the file", () => {
    const summary = ok(hostile);
    expect(Object.keys(summary).sort()).toEqual(
      ["date", "distanceKm", "durationMinutes", "elevationGainM", "type"].sort(),
    );
    const serialized = JSON.stringify(summary);
    for (const marker of [
      "151",
      "47.0",
      "11.0",
      "script",
      "alert",
      "Garmin",
      "Morning",
      "onerror",
      "hr",
    ]) {
      expect(serialized).not.toContain(marker);
    }
    expect(typeof summary.date).toBe("string");
    expect(ACTIVITY_TYPES).toContain(summary.type);
  });

  it("does not return heart-rate values from GPX or TCX", () => {
    expect(JSON.stringify(ok(TCX("Running")))).not.toMatch(/140|120|heart|bpm/i);
    expect(JSON.stringify(ok(hostile))).not.toMatch(/151|heart|bpm/i);
  });

  it("refuses a file that declares an entity, including the external-entity (XXE) form", () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
      <gpx><trk><type>&xxe;</type></trk></gpx>`;
    expect(failureOf(xxe)).toBe("unreadable");
    const bomb = `<!DOCTYPE gpx [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><gpx>&b;</gpx>`;
    expect(failureOf(bomb)).toBe("unreadable");
  });

  it("does not insert the parsed document or any file text into the page", () => {
    const before = document.body.innerHTML;
    const scriptsBefore = document.scripts.length;
    ok(hostile);
    expect(document.body.innerHTML).toBe(before);
    expect(document.scripts.length).toBe(scriptsBefore);
  });

  it("makes no outbound request while reading", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const beacon = vi.fn();
    vi.stubGlobal("navigator", { sendBeacon: beacon });
    class Socket {
      constructor() {
        throw new Error("no sockets");
      }
    }
    vi.stubGlobal("XMLHttpRequest", Socket);
    vi.stubGlobal("WebSocket", Socket);
    await readImportFile({ size: 10, text: async () => hostile });
    await readImportFile({ size: 10, text: async () => TCX("Running") });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });

  it("keeps the reader source free of markup insertion, network calls, storage, and heart-rate reads", () => {
    for (const file of ["reader.ts", "activity-label.ts"]) {
      const source = readFileSync(join(__dirname, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(source).not.toMatch(
        /innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML/,
      );
      expect(source).not.toMatch(
        /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB/,
      );
      expect(source).not.toMatch(/HeartRate|heartrate|\bhr\b|Bpm/i);
      expect(source).not.toMatch(/appendChild|importNode|adoptNode/);
    }
  });
});

describe("AC-04: a file over 20 MB or an unparsable file is refused with a safe error", () => {
  it("refuses a file over 20 MB without reading it", async () => {
    const text = vi.fn(async () => GPX("running"));
    const result = await readImportFile({ size: IMPORT_MAX_BYTES + 1, text });
    expect(result).toEqual({ ok: false, reason: "too_large" });
    expect(text).not.toHaveBeenCalled();
  });

  it("accepts a file of exactly 20 MB", async () => {
    const result = await readImportFile({
      size: IMPORT_MAX_BYTES,
      text: async () => GPX("running"),
    });
    expect(result.ok).toBe(true);
  });

  it("refuses text longer than 20 MB even when the reported size was small", () => {
    expect(failureOf("x".repeat(IMPORT_MAX_BYTES + 1))).toBe("too_large");
  });

  it("refuses files that are not well-formed XML", () => {
    expect(failureOf("")).toBe("unreadable");
    expect(failureOf("not xml at all")).toBe("unreadable");
    expect(failureOf("<gpx><trk></gpx>")).toBe("unreadable");
  });

  it("refuses well-formed XML that is neither GPX nor TCX", () => {
    expect(failureOf("<html><body>hello</body></html>")).toBe("unreadable");
  });

  it("reports a file with no usable values as no_usable_data, so manual entry is offered", () => {
    expect(failureOf("<gpx></gpx>")).toBe("no_usable_data");
    expect(failureOf(`<TrainingCenterDatabase><Activities/></TrainingCenterDatabase>`)).toBe(
      "no_usable_data",
    );
    expect(
      failureOf(
        TCX("Running", "<Lap><TotalTimeSeconds>x</TotalTimeSeconds></Lap>").replace(
          /<Id>.*<\/Id>/,
          "",
        ),
      ),
    ).toBe("no_usable_data");
    expect(failureOf(TCX("Running", ""))).toBe("ok");
  });

  it("returns an unreadable result when the file cannot be read or the parser throws", async () => {
    const unreadable = await readImportFile({
      size: 5,
      text: async () => {
        throw new Error("disk error with /private/path");
      },
    });
    expect(unreadable).toEqual({ ok: false, reason: "unreadable" });

    vi.stubGlobal(
      "DOMParser",
      class {
        parseFromString(): never {
          throw new Error("boom");
        }
      },
    );
    expect(failureOf(GPX("running"))).toBe("unreadable");
  });

  it("carries only a code, never file content, in a failure", () => {
    const result = parseImportText("<secret>raw health data</secret>");
    expect(result).toEqual({ ok: false, reason: "unreadable" });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});
