import { describe, expect, it } from "vitest";
import { parseTrekDate, trekCountdown } from "./trek";

describe("REQ-016 trek date (FR-9.5 to FR-9.8)", () => {
  it("AC-03 FR-9.5 accepts a real calendar date", () => {
    expect(parseTrekDate("2027-07-23")).toEqual({ ok: true, date: "2027-07-23" });
    expect(parseTrekDate("  2027-07-23  ")).toEqual({ ok: true, date: "2027-07-23" });
    expect(parseTrekDate("2028-02-29")).toEqual({ ok: true, date: "2028-02-29" });
  });

  it.each([undefined, null, "", "   "])("AC-03 FR-9.7 %j removes the date", (value) => {
    expect(parseTrekDate(value)).toEqual({ ok: true, date: null });
  });

  it.each(["2027-02-30", "2027-13-01", "23.07.2027", "2027-7-23", "tomorrow", "2027-07-23T10:00"])(
    "AC-03 rejects %j",
    (value) => {
      expect(parseTrekDate(value)).toEqual({ ok: false, errors: { date: "invalid" } });
    },
  );

  it.each([123, true, {}])("AC-03 rejects a value that is not text: %j", (value) => {
    expect(parseTrekDate(value)).toEqual({ ok: false, errors: { date: "invalid" } });
  });

  it("AC-03 rejects a list, which is what a repeated form field would give", () => {
    expect(parseTrekDate(["2027-07-23"])).toEqual({ ok: false, errors: { date: "invalid" } });
  });

  it("AC-03 FR-9.6 counts the days and whole weeks to the trek", () => {
    expect(trekCountdown("2027-07-23", "2026-12-14")).toEqual({
      date: "2027-07-23",
      days: 221,
      weeks: 31,
    });
    expect(trekCountdown("2027-07-23", "2027-07-16")).toMatchObject({ days: 7, weeks: 1 });
    expect(trekCountdown("2027-07-23", "2027-07-17")).toMatchObject({ days: 6, weeks: 0 });
    expect(trekCountdown("2027-07-23", "2027-07-23")).toMatchObject({ days: 0, weeks: 0 });
  });

  it("AC-03 FR-9.7 there is no countdown without a date, with a bad date, or after the trek began", () => {
    expect(trekCountdown(null, "2026-12-14")).toBeNull();
    expect(trekCountdown("not a date", "2026-12-14")).toBeNull();
    expect(trekCountdown("2027-07-23", "not a date")).toBeNull();
    expect(trekCountdown("2027-07-23", "2027-07-24")).toBeNull();
  });

  it("AC-03 FR-9.8 the countdown carries no route, distance, or ascent", () => {
    const view = trekCountdown("2027-07-23", "2026-12-14");
    expect(Object.keys(view ?? {}).sort()).toEqual(["date", "days", "weeks"]);
  });
});
