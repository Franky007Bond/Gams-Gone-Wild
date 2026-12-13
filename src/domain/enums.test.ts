import { describe, expect, it } from "vitest";
import { ACTIVITY_TYPES, isActivityType } from "./activity-types";
import { ANALYTICS_EVENT_NAMES, isAnalyticsEventName } from "./analytics-events";

describe("persisted enumerations", () => {
  it("AC-01 there are exactly seven activity types (FR-2.4) and the guard accepts only them", () => {
    expect(ACTIVITY_TYPES).toHaveLength(7);
    expect(isActivityType("running")).toBe(true);
    expect(isActivityType("swimming")).toBe(false);
    expect(isActivityType(undefined)).toBe(false);
  });

  it("AC-04 only allowlisted analytics events are accepted (SC-006)", () => {
    expect(isAnalyticsEventName("page_view")).toBe(true);
    for (const name of ANALYTICS_EVENT_NAMES) expect(isAnalyticsEventName(name)).toBe(true);
    expect(isAnalyticsEventName("user_clicked_profile")).toBe(false);
    expect(isAnalyticsEventName(42)).toBe(false);
  });
});
