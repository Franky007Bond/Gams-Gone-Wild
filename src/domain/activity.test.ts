import { describe, expect, it } from "vitest";
import {
  DISTANCE_MAX_KM,
  DURATION_MAX_MINUTES,
  ELEVATION_MAX_M,
  NOTES_MAX_LENGTH,
  isActivityId,
  isCalendarDate,
  parseActivityInput,
  utcDate,
} from "./activity";
import { ACTIVITY_TYPES } from "./activity-types";

const TODAY = "2026-12-14";
const valid = { date: "2026-12-13", type: "running", durationMinutes: "45" };

function parse(input: unknown) {
  return parseActivityInput(input, TODAY);
}

function errorsOf(input: unknown) {
  const result = parse(input);
  if (result.ok) throw new Error("expected input to be rejected");
  return result.errors;
}

describe("activity input (REQ-007)", () => {
  it("AC-01 accepts the minimum: date, type, and duration", () => {
    expect(parse(valid)).toEqual({
      ok: true,
      value: {
        date: "2026-12-13",
        type: "running",
        durationMinutes: 45,
        distanceKm: null,
        elevationGainM: null,
        effort: null,
        notes: null,
        onlyTotals: false,
      },
    });
  });

  it("AC-01 accepts every optional field and every one of the seven types", () => {
    for (const type of ACTIVITY_TYPES) {
      expect(parse({ ...valid, type })).toMatchObject({ ok: true, value: { type } });
    }
    expect(
      parse({
        ...valid,
        distanceKm: "12.3",
        elevationGainM: "850",
        effort: "7",
        notes: "  Lovely ridge walk  ",
        onlyTotals: "on",
      }),
    ).toEqual({
      ok: true,
      value: {
        date: "2026-12-13",
        type: "running",
        durationMinutes: 45,
        distanceKm: 12.3,
        elevationGainM: 850,
        effort: 7,
        notes: "Lovely ridge walk",
        onlyTotals: true,
      },
    });
  });

  it("accepts numbers as well as text, as a non-form caller would send them", () => {
    expect(parse({ ...valid, durationMinutes: 45, distanceKm: 5.5, effort: 3 })).toMatchObject({
      ok: true,
      value: { durationMinutes: 45, distanceKm: 5.5, effort: 3 },
    });
  });

  it("AC-01 keeps kilometres to one decimal place, accepting a comma", () => {
    expect(parse({ ...valid, distanceKm: "5,25" })).toMatchObject({
      ok: true,
      value: { distanceKm: 5.3 },
    });
    expect(parse({ ...valid, distanceKm: "0" })).toMatchObject({
      ok: true,
      value: { distanceKm: 0 },
    });
  });

  it("AC-02 leaves a missing effort empty so training load can estimate it", () => {
    for (const effort of [undefined, null, "", "  "]) {
      expect(parse({ ...valid, effort })).toMatchObject({ ok: true, value: { effort: null } });
    }
  });

  it("FR-2.3 accepts today and past dates, and one day of time-zone slack, but not further ahead", () => {
    expect(parse({ ...valid, date: TODAY }).ok).toBe(true);
    expect(parse({ ...valid, date: "2026-12-01" }).ok).toBe(true);
    expect(parse({ ...valid, date: "2026-12-15" }).ok).toBe(true);
    expect(errorsOf({ ...valid, date: "2026-12-16" })).toEqual({ date: "future_date" });
  });

  it("rejects missing, malformed, and impossible dates", () => {
    expect(errorsOf({ ...valid, date: "" })).toEqual({ date: "required" });
    expect(errorsOf({ ...valid, date: undefined })).toEqual({ date: "required" });
    for (const date of [
      "13/12/2026",
      "2026-13-01",
      "2026-02-30",
      "2026-2-3",
      "yesterday",
      20261213,
    ]) {
      expect(errorsOf({ ...valid, date })).toEqual({ date: "invalid" });
    }
  });

  it("rejects a missing or unknown activity type", () => {
    expect(errorsOf({ ...valid, type: "" })).toEqual({ type: "required" });
    expect(errorsOf({ ...valid, type: "swimming" })).toEqual({ type: "invalid" });
    expect(errorsOf({ ...valid, type: ["running"] })).toEqual({ type: "invalid" });
  });

  it("rejects a missing, zero, negative, fractional, or absurd duration", () => {
    expect(errorsOf({ ...valid, durationMinutes: "" })).toEqual({ durationMinutes: "required" });
    expect(errorsOf({ ...valid, durationMinutes: "0" })).toEqual({
      durationMinutes: "out_of_range",
    });
    expect(errorsOf({ ...valid, durationMinutes: String(DURATION_MAX_MINUTES + 1) })).toEqual({
      durationMinutes: "out_of_range",
    });
    for (const durationMinutes of ["-5", "4.5", "1e3", "abc", "NaN", "Infinity", "12 3"]) {
      expect(errorsOf({ ...valid, durationMinutes })).toEqual({ durationMinutes: "invalid" });
    }
    expect(parse({ ...valid, durationMinutes: String(DURATION_MAX_MINUTES) }).ok).toBe(true);
  });

  it("rejects bad distance and elevation, and non-text values", () => {
    expect(errorsOf({ ...valid, distanceKm: "-1" })).toEqual({ distanceKm: "invalid" });
    expect(errorsOf({ ...valid, distanceKm: "far" })).toEqual({ distanceKm: "invalid" });
    expect(errorsOf({ ...valid, distanceKm: String(DISTANCE_MAX_KM + 1) })).toEqual({
      distanceKm: "out_of_range",
    });
    expect(errorsOf({ ...valid, distanceKm: {} })).toEqual({ distanceKm: "invalid" });
    expect(errorsOf({ ...valid, elevationGainM: "-1" })).toEqual({ elevationGainM: "invalid" });
    expect(errorsOf({ ...valid, elevationGainM: "1.5" })).toEqual({ elevationGainM: "invalid" });
    expect(errorsOf({ ...valid, elevationGainM: String(ELEVATION_MAX_M + 1) })).toEqual({
      elevationGainM: "out_of_range",
    });
    expect(parse({ ...valid, elevationGainM: "0" }).ok).toBe(true);
  });

  it("accepts effort 1 to 10 only", () => {
    for (const effort of ["1", "5", "10"]) expect(parse({ ...valid, effort }).ok).toBe(true);
    for (const effort of ["0", "11"]) {
      expect(errorsOf({ ...valid, effort })).toEqual({ effort: "out_of_range" });
    }
    for (const effort of ["5.5", "-3", "high"]) {
      expect(errorsOf({ ...valid, effort })).toEqual({ effort: "invalid" });
    }
  });

  it("limits notes in length and refuses control characters, keeping line breaks", () => {
    expect(parse({ ...valid, notes: "a".repeat(NOTES_MAX_LENGTH) }).ok).toBe(true);
    expect(errorsOf({ ...valid, notes: "a".repeat(NOTES_MAX_LENGTH + 1) })).toEqual({
      notes: "too_long",
    });
    expect(errorsOf({ ...valid, notes: "bad\u0000note" })).toEqual({ notes: "invalid" });
    expect(errorsOf({ ...valid, notes: 42 })).toEqual({ notes: "invalid" });
    expect(parse({ ...valid, notes: "line one\nline two\ttabbed" })).toMatchObject({
      ok: true,
      value: { notes: "line one\nline two\ttabbed" },
    });
    expect(parse({ ...valid, notes: "   " })).toMatchObject({ ok: true, value: { notes: null } });
  });

  it("treats only the checkbox values as true for only-totals", () => {
    for (const onlyTotals of ["on", "true", "yes", true]) {
      expect(parse({ ...valid, onlyTotals })).toMatchObject({ value: { onlyTotals: true } });
    }
    for (const onlyTotals of [undefined, "", "off", "false", 1, "ON"]) {
      expect(parse({ ...valid, onlyTotals })).toMatchObject({ value: { onlyTotals: false } });
    }
  });

  it("SC-002 reports every problem at once, and rejects non-object input", () => {
    expect(errorsOf({})).toEqual({
      date: "required",
      type: "required",
      durationMinutes: "required",
    });
    for (const input of [null, undefined, "text", 5, []]) {
      expect(errorsOf(input)).toMatchObject({ date: "required", type: "required" });
    }
  });

  it("SC-002 ignores forged identity, ownership, source, and role keys", () => {
    const result = parse({
      ...valid,
      userId: "someone-else",
      user_id: "someone-else",
      id: "00000000-0000-4000-8000-000000000000",
      imported: true,
      role: "organizer",
      created_at: "2020-01-01",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Object.keys(result.value).sort()).toEqual([
        "date",
        "distanceKm",
        "durationMinutes",
        "effort",
        "elevationGainM",
        "notes",
        "onlyTotals",
        "type",
      ]);
    }
  });

  it("keeps markup in notes as plain text for the renderer to escape (SC-010)", () => {
    const notes = '<img src=x onerror="alert(1)">';
    expect(parse({ ...valid, notes })).toMatchObject({ ok: true, value: { notes } });
  });
});

describe("date helpers", () => {
  it("recognises real calendar dates only", () => {
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2026-12-1")).toBe(false);
  });

  it("returns the UTC calendar date of an instant", () => {
    expect(utcDate(new Date("2026-12-14T23:30:00Z"))).toBe("2026-12-14");
    expect(utcDate(new Date("2026-12-15T00:00:00Z"))).toBe("2026-12-15");
  });

  it("recognises activity ids as UUIDs", () => {
    expect(isActivityId("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(isActivityId("123")).toBe(false);
    expect(isActivityId("123e4567-e89b-12d3-a456-426614174000; drop table")).toBe(false);
    expect(isActivityId(undefined)).toBe(false);
  });
});
