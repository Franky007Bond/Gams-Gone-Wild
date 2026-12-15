import { beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentMember = vi.hoisted(() => vi.fn());
const reportBrowserEvent = vi.hoisted(() => vi.fn(async () => undefined));
const reportImportFailure = vi.hoisted(() => vi.fn(async () => true));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/access/commands", () => ({ getCurrentMember }));
vi.mock("@/server/activities/commands", () => ({
  submitNewActivity: vi.fn(),
  submitImportedActivity: vi.fn(),
}));
vi.mock("@/server/analytics/commands", () => ({ reportBrowserEvent }));
vi.mock("@/server/monitoring/commands", () => ({ reportImportFailure }));

import { reportImportErrorAction } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("failed import report (REQ-020, FR-13.4)", () => {
  it("counts the event and reports the category alone for a signed-in member", async () => {
    getCurrentMember.mockResolvedValue({ id: "member-1" });
    await reportImportErrorAction();
    expect(reportBrowserEvent).toHaveBeenCalledWith({ event: "import_error" });
    expect(reportImportFailure).toHaveBeenCalledWith();
  });

  it("SC-001 sends nothing to monitoring for a signed-out request", async () => {
    getCurrentMember.mockResolvedValue(null);
    await reportImportErrorAction();
    expect(reportImportFailure).not.toHaveBeenCalled();
    expect(reportBrowserEvent).not.toHaveBeenCalled();
  });
});
