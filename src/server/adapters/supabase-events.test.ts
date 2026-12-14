import { beforeEach, describe, expect, it, vi } from "vitest";

const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("./supabase-admin", () => ({ createAdminClient }));

import { createEventCounter } from "./supabase-events";

const rpc = vi.fn();

beforeEach(() => {
  rpc.mockReset();
  createAdminClient.mockReset();
  createAdminClient.mockImplementation(() => ({ rpc }));
});

describe("SC-006 the counter adapter", () => {
  it("calls record_event with the event name and no other argument", async () => {
    rpc.mockResolvedValue({ error: null });
    await createEventCounter({}).increment("favorite_saved");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_event", { p_event_name: "favorite_saved" });
  });

  it("fails with a generic message that carries no provider detail", async () => {
    rpc.mockResolvedValue({ error: { message: "secret detail" } });
    await expect(createEventCounter({}).increment("favorite_saved")).rejects.toThrow(
      "could not count event",
    );
  });
});
