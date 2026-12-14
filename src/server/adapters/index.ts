// Adapter seams (DR-5). Contracts only: vendor SDKs are wired in by the issues that first
// need them (persistence REQ-006/003, email REQ-021, monitoring REQ-020, video REQ-014).
// Application code depends on these interfaces, never on vendor types.

/** Persistence and auth boundary (Supabase). Methods are defined by REQ-006 and REQ-003. */
export interface PersistenceAdapter {
  readonly kind: "persistence";
}

/** Transactional email (Resend). Methods are defined by REQ-021. */
export interface EmailAdapter {
  readonly kind: "email";
}

/** Error monitoring (Sentry). Methods and redaction are defined by REQ-020. */
export interface MonitoringAdapter {
  readonly kind: "monitoring";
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
