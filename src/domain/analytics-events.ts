// FR-13.1 / SC-006: the only events the first-party counter may record. Values mirror the
// analytics_events.event_name check constraint; a test keeps the two in step.
export const ANALYTICS_EVENT_NAMES = [
  "page_view",
  "activity_log_started",
  "activity_saved_manual",
  "activity_saved_import",
  "import_error",
  "motivation_used",
  "mood_picker_used",
  "favorite_saved",
  "resource_opened",
  "badge_shelf_opened",
  "weekly_email_opt_in",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

export function isAnalyticsEventName(value: unknown): value is AnalyticsEventName {
  return typeof value === "string" && (ANALYTICS_EVENT_NAMES as readonly string[]).includes(value);
}
