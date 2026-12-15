import { describe, expect, it, vi } from "vitest";

const ResendCtor = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({ Resend: ResendCtor }));

import { createEmailAdapter, createResendEmailAdapter, type ResendClient } from "./resend";

const MESSAGE = {
  to: "alice@example.com",
  subject: "Subject",
  text: "plain",
  html: "<p>html</p>",
};

function client(result: { error: unknown } | Error) {
  const send = vi.fn<ResendClient["emails"]["send"]>(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { send, client: { emails: { send } } as ResendClient };
}

describe("Resend email adapter (SC-004, SC-014)", () => {
  it("sends the message from the configured address and reports acceptance", async () => {
    const { send, client: c } = client({ error: null });
    const adapter = createEmailAdapter({ client: c, from: "Astro <astro@gams.example>" });
    expect(await adapter.send(MESSAGE)).toBe(true);
    expect(send).toHaveBeenCalledWith(
      { from: "Astro <astro@gams.example>", ...MESSAGE },
      undefined,
    );
  });

  it("adds the List-Unsubscribe header and the idempotency key when given", async () => {
    const { send, client: c } = client({ error: null });
    const adapter = createEmailAdapter({ client: c, from: "a@b.example" });
    await adapter.send({
      ...MESSAGE,
      unsubscribeUrl: "https://gams.example/unsubscribe?t=x",
      idempotencyKey: "recap-1",
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: { "List-Unsubscribe": "<https://gams.example/unsubscribe?t=x>" },
      }),
      { idempotencyKey: "recap-1" },
    );
  });

  it("AC-03 reports a provider error as false without exposing it, and does not retry", async () => {
    const { send, client: c } = client({ error: { message: "secret provider text" } });
    const adapter = createEmailAdapter({ client: c, from: "a@b.example" });
    expect(await adapter.send(MESSAGE)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports a thrown error as false and does not retry", async () => {
    const { send, client: c } = client(new Error("network down with re_key123"));
    const adapter = createEmailAdapter({ client: c, from: "a@b.example" });
    expect(await adapter.send(MESSAGE)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("builds the real client from server configuration only", () => {
    const adapter = createResendEmailAdapter({
      RESEND_API_KEY: "re_key",
      RESEND_FROM: "a@b.example",
    });
    expect(adapter.kind).toBe("email");
    expect(ResendCtor).toHaveBeenCalledWith("re_key");
  });

  it("reads process.env when no environment is passed", () => {
    vi.stubEnv("RESEND_API_KEY", "re_env");
    vi.stubEnv("RESEND_FROM", "a@b.example");
    expect(createResendEmailAdapter().kind).toBe("email");
    expect(ResendCtor).toHaveBeenCalledWith("re_env");
    vi.unstubAllEnvs();
  });

  it("fails closed without configuration", () => {
    expect(() => createResendEmailAdapter({})).toThrow(/must be set/);
    expect(() => createResendEmailAdapter({ RESEND_API_KEY: "k" })).toThrow(/must be set/);
    expect(() => createResendEmailAdapter({ RESEND_FROM: "a@b.example" })).toThrow(/must be set/);
  });
});
