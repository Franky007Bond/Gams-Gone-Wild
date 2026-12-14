import { describe, expect, it } from "vitest";
import {
  organizerVideoHref,
  toMotivationAdminView,
  type MotivationAdminRow,
} from "./motivation-admin";

const VIDEO: MotivationAdminRow = {
  id: "00000000-0000-4000-8000-000000000001",
  kind: "video",
  body: "A steady climb",
  attribution: null,
  video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  status: "pending",
};

describe("REQ-016 Organizer queue view (FR-10.1, FR-10.3, SC-009)", () => {
  it("builds the watch link from the video id", () => {
    expect(organizerVideoHref("https://youtu.be/dQw4w9WgXcQ?t=5")).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
  });

  it.each([
    null,
    "",
    "http://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://evil.example/watch?v=dQw4w9WgXcQ",
    "javascript:alert(1)",
  ])("SC-009 gives no link for %j", (value) => {
    expect(organizerVideoHref(value)).toBeNull();
  });

  it("a video row becomes a view with a rebuilt link and no author or approver", () => {
    const view = toMotivationAdminView(VIDEO, true);
    expect(view).toEqual({
      id: VIDEO.id,
      kind: "video",
      status: "pending",
      body: "A steady climb",
      attribution: null,
      href: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      flagged: true,
    });
  });

  it("a quote has no link and an empty video field", () => {
    const view = toMotivationAdminView(
      { ...VIDEO, kind: "quote", attribution: "Reinhold Messner", video_url: null },
      false,
    );
    expect(view.href).toBeNull();
    expect(view.videoUrl).toBe("");
    expect(view.attribution).toBe("Reinhold Messner");
  });

  it("SC-009 a video whose stored address fails the check gets no link", () => {
    expect(
      toMotivationAdminView({ ...VIDEO, video_url: "https://evil.example/x" }, false).href,
    ).toBeNull();
  });
});
