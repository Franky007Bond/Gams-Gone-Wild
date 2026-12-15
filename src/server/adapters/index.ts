// Adapter seams (DR-5). Contracts only: vendor SDKs are wired in by the issues that first
// need them (persistence REQ-006/003, email REQ-021, monitoring REQ-020, video REQ-014).
// Application code depends on these interfaces, never on vendor types.
import type { ErrorReport } from "@/domain/error-report";

/** Persistence and auth boundary (Supabase). Methods are defined by REQ-006 and REQ-003. */
export interface PersistenceAdapter {
  readonly kind: "persistence";
}

/** One transactional email (REQ-021). Plain values only: no vendor types. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Adds the List-Unsubscribe header for this address when present (FR-9.4). */
  unsubscribeUrl?: string;
  /** Makes a repeated send of the same message a no-op at the provider (SC-014, REQ-022). */
  idempotencyKey?: string;
}

/** Transactional email (Resend), implemented in ./resend (REQ-021). */
export interface EmailAdapter {
  readonly kind: "email";
  /**
   * True when the provider accepted the message. Never throws and never retries: a failure comes
   * back as false with no provider detail, so nothing about the provider reaches a caller (SC-004).
   */
  send(message: EmailMessage): Promise<boolean>;
}

/** Error monitoring (Sentry), implemented in ./sentry (REQ-020). */
export interface MonitoringAdapter {
  readonly kind: "monitoring";
  /**
   * Sends one already-redacted report. True when the provider accepted it. Never throws and never
   * retries: when the provider is down the answer is false and nothing about the provider reaches
   * a caller (SC-004, AC-03). It takes the `ErrorReport` shape only, so nothing else can be sent.
   */
  report(report: ErrorReport): Promise<boolean>;
}

/** Privacy-enhanced video embeds (YouTube), implemented in ./youtube (REQ-014). */
export interface VideoAdapter {
  readonly kind: "video";
  /** The privacy-enhanced address the browser loads after a tap. Takes a validated video id. */
  embedUrl(videoId: string): string;
  /** False only when the provider clearly says the video is gone (FR-7.13). */
  isAvailable(videoId: string): Promise<boolean>;
}

export interface Adapters {
  persistence: PersistenceAdapter;
  email: EmailAdapter;
  monitoring: MonitoringAdapter;
  video: VideoAdapter;
}
