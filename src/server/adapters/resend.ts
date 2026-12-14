// Resend email adapter (REQ-021; SC-004, SC-014, SC-017). Server-only: the API key never leaves
// the server. The account's region (`eu-west-1`) is a Resend account and domain setting, checked
// in the SC-015 provider record. A failed send is reported as `false`, never retried here, and
// never carries provider text back to a caller.
import { Resend } from "resend";
import type { EmailAdapter, EmailMessage } from "./index";

/** The slice of the Resend client this adapter uses, so tests need no network. */
export interface ResendClient {
  emails: {
    send(
      payload: {
        from: string;
        to: string;
        subject: string;
        text: string;
        html: string;
        headers?: Record<string, string>;
      },
      options?: { idempotencyKey?: string },
    ): Promise<{ error: unknown }>;
  };
}

export interface ResendConfig {
  client: ResendClient;
  /** A sender address on a domain verified in Resend. */
  from: string;
}

export function createEmailAdapter(config: ResendConfig): EmailAdapter {
  return {
    kind: "email",
    async send(message: EmailMessage) {
      try {
        const { error } = await config.client.emails.send(
          {
            from: config.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
            html: message.html,
            ...(message.unsubscribeUrl
              ? { headers: { "List-Unsubscribe": `<${message.unsubscribeUrl}>` } }
              : {}),
          },
          message.idempotencyKey ? { idempotencyKey: message.idempotencyKey } : undefined,
        );
        return !error;
      } catch {
        return false;
      }
    },
  };
}

/** Reads server configuration. Throws, so a misconfigured server fails closed. */
export function createResendEmailAdapter(
  env: Record<string, string | undefined> = process.env,
): EmailAdapter {
  const apiKey = env.RESEND_API_KEY;
  const from = env.RESEND_FROM;
  if (!apiKey || !from) {
    throw new Error("RESEND_API_KEY and RESEND_FROM must be set on the server");
  }
  return createEmailAdapter({ client: new Resend(apiKey), from });
}
