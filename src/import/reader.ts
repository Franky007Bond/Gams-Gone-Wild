// Browser GPX/TCX import reader (REQ-008; FR-3.1-FR-3.3, FR-3.11-FR-3.14; SC-005, SC-010).
//
// The local-import boundary: a file is read on the device, parsed with the browser's DOMParser
// as application/xml into a detached document that is never inserted into the page, and reduced
// to a summary of numbers plus an activity type from a fixed list. No string from the file
// reaches the result, so nothing from it can be rendered or sent anywhere. Heart rate is never
// read (FR-3.2). The file, its text, and the parsed document are not kept: they go out of scope
// when the functions return. No parser library is used (AQ-6); FIT is deferred.
import {
  DISTANCE_MAX_KM,
  DURATION_MAX_MINUTES,
  ELEVATION_MAX_M,
  isCalendarDate,
  type ActivityFormValues,
} from "@/domain/activity";
import type { ActivityType } from "@/domain/activity-types";
import { mapActivityLabel } from "./activity-label";

/** FR-3.14: files larger than 20 MB are refused without being read. */
export const IMPORT_MAX_BYTES = 20 * 1024 * 1024;

/**
 * The editable summary (FR-3.2, FR-3.5). A value the file does not state, or states outside the
 * range the activity rules accept, is null and is left for the member to enter. This is the only
 * thing that leaves the reader.
 */
export interface ImportSummary {
  date: string | null;
  type: ActivityType;
  durationMinutes: number | null;
  distanceKm: number | null;
  elevationGainM: number | null;
}

/** Why a file was refused. Codes only, so no file content can reach an error message. */
export type ImportFailure = "too_large" | "unreadable" | "no_usable_data";

export type ImportResult =
  { ok: true; summary: ImportSummary } | { ok: false; reason: ImportFailure };

const failure = (reason: ImportFailure): ImportResult => ({ ok: false, reason });

// What each format yields before it is reduced to the summary.
interface RawSummary {
  label: string | null;
  dateText: string | null;
  seconds: number | null;
  meters: number | null;
  ascentMeters: number | null;
}

// An XML entity declaration can expand into a huge string. Browsers do not fetch external
// entities, but internal ones are expanded, so a file declaring any is refused (SC-005).
const ENTITY_DECLARATION = /<!ENTITY/i;
const NUMBER = /^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const EARTH_RADIUS_M = 6_371_000;

function toNumber(raw: string | null | undefined): number | null {
  const trimmed = raw?.trim();
  if (!trimmed || !NUMBER.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** The calendar date at the start of an ISO timestamp, or null when it is not a real date. */
function toDate(raw: string | null): string | null {
  const day = raw?.trim().slice(0, 10) ?? "";
  return isCalendarDate(day) ? day : null;
}

function toTime(raw: string | null): number | null {
  const time = raw === null ? Number.NaN : Date.parse(raw.trim());
  return Number.isNaN(time) ? null : time;
}

// Namespace-agnostic lookups: Garmin files use default namespaces, other tools use prefixes.
function descendants(parent: Element, name: string): Element[] {
  return Array.from(parent.getElementsByTagNameNS("*", name));
}

function children(parent: Element, name: string): Element[] {
  return Array.from(parent.children).filter((child) => child.localName === name);
}

function childText(parent: Element, name: string): string | null {
  return children(parent, name)[0]?.textContent ?? null;
}

function sum(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length === 0 ? null : present.reduce((total, value) => total + value, 0);
}

/** Total climb: the sum of every rise between consecutive elevation readings, in metres. */
function totalAscent(elevations: Array<number | null>): number | null {
  const present = elevations.filter((value): value is number => value !== null);
  if (present.length < 2) return null;
  let climb = 0;
  for (let index = 1; index < present.length; index += 1) {
    if (present[index] > present[index - 1]) climb += present[index] - present[index - 1];
  }
  return climb;
}

interface GeoPoint {
  lat: number;
  lon: number;
}

function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function geoPoint(point: Element): GeoPoint | null {
  const lat = toNumber(point.getAttribute("lat"));
  const lon = toNumber(point.getAttribute("lon"));
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

// GPX has no summary block, so distance, duration, and climb are worked out from the track
// points. The points are read here and dropped; only the three totals leave.
function readGpx(root: Element): RawSummary {
  const label = children(root, "trk").map((track) => childText(track, "type"))[0] ?? null;
  const segments = descendants(root, "trkseg");
  const points = segments.flatMap((segment) => children(segment, "trkpt"));

  let meters = 0;
  let measured = false;
  for (const segment of segments) {
    const located = children(segment, "trkpt").map(geoPoint);
    for (let index = 1; index < located.length; index += 1) {
      const from = located[index - 1];
      const to = located[index];
      if (from && to) {
        meters += haversineMeters(from, to);
        measured = true;
      }
    }
  }

  const timeTexts = points.map((point) => childText(point, "time"));
  const times = timeTexts.map(toTime).filter((time): time is number => time !== null);
  // reduce, not Math.max(...times): a long track would overflow the argument limit.
  const latest = times.reduce((a, time) => Math.max(a, time), -Infinity);
  const earliest = times.reduce((a, time) => Math.min(a, time), Infinity);
  const seconds = times.length < 2 ? null : (latest - earliest) / 1000;
  const metadata = children(root, "metadata")[0];

  return {
    label,
    dateText:
      timeTexts.find((time) => toDate(time) !== null) ??
      (metadata ? childText(metadata, "time") : null),
    seconds,
    meters: measured ? meters : null,
    ascentMeters: totalAscent(points.map((point) => toNumber(childText(point, "ele")))),
  };
}

// TCX carries lap totals, so distance and duration are summed from the laps. Climb comes from the
// altitude of the track points. Only the first activity in the file is read.
function readTcx(root: Element): RawSummary {
  const activity = descendants(root, "Activity")[0] ?? root;
  const laps = children(activity, "Lap");
  return {
    label: activity.getAttribute("Sport"),
    dateText: laps[0]?.getAttribute("StartTime") ?? childText(activity, "Id"),
    seconds: sum(laps.map((lap) => toNumber(childText(lap, "TotalTimeSeconds")))),
    meters: sum(laps.map((lap) => toNumber(childText(lap, "DistanceMeters")))),
    ascentMeters: totalAscent(
      descendants(activity, "AltitudeMeters").map((altitude) => toNumber(altitude.textContent)),
    ),
  };
}

function inRange(value: number | null, max: number): number | null {
  return value !== null && value >= 0 && value <= max ? value : null;
}

function summarize(raw: RawSummary): ImportResult {
  const durationMinutes =
    raw.seconds !== null && raw.seconds > 0
      ? inRange(Math.max(1, Math.round(raw.seconds / 60)), DURATION_MAX_MINUTES)
      : null;
  const distanceKm =
    raw.meters === null ? null : inRange(Math.round(raw.meters / 100) / 10, DISTANCE_MAX_KM);
  const elevationGainM =
    raw.ascentMeters === null ? null : inRange(Math.round(raw.ascentMeters), ELEVATION_MAX_M);
  const date = toDate(raw.dateText);

  // FR-3.8: a file that yields none of the values is "no usable data", not an empty form.
  if (date === null && durationMinutes === null && distanceKm === null && elevationGainM === null) {
    return failure("no_usable_data");
  }
  return {
    ok: true,
    summary: {
      date,
      type: mapActivityLabel(raw.label),
      durationMinutes,
      distanceKm,
      elevationGainM,
    },
  };
}

/** Reads the summary out of GPX or TCX text. Never throws; a bad file yields a failure code. */
export function parseImportText(content: string): ImportResult {
  if (content.length > IMPORT_MAX_BYTES) return failure("too_large");
  if (ENTITY_DECLARATION.test(content)) return failure("unreadable");

  let document: Document;
  try {
    document = new DOMParser().parseFromString(content, "application/xml");
  } catch {
    return failure("unreadable");
  }
  if (document.getElementsByTagName("parsererror").length > 0) return failure("unreadable");

  const root = document.documentElement;
  if (root.localName === "gpx") return summarize(readGpx(root));
  if (root.localName === "TrainingCenterDatabase") return summarize(readTcx(root));
  return failure("unreadable");
}

/**
 * Reads a picked or dropped file (FR-3.1). The size is checked before the content is read.
 * Only the summary comes back; the file is not stored, uploaded, or logged (FR-3.12).
 */
export async function readImportFile(file: Pick<File, "size" | "text">): Promise<ImportResult> {
  if (file.size > IMPORT_MAX_BYTES) return failure("too_large");
  let content: string;
  try {
    content = await file.text();
  } catch {
    return failure("unreadable");
  }
  return parseImportText(content);
}

/** The summary as the text the activity form fills in. Values the file did not give stay empty. */
export function summaryToFormValues(summary: ImportSummary): ActivityFormValues {
  const values: ActivityFormValues = { type: summary.type };
  if (summary.date !== null) values.date = summary.date;
  if (summary.durationMinutes !== null) values.durationMinutes = String(summary.durationMinutes);
  if (summary.distanceKm !== null) values.distanceKm = summary.distanceKm.toFixed(1);
  if (summary.elevationGainM !== null) values.elevationGainM = String(summary.elevationGainM);
  return values;
}
