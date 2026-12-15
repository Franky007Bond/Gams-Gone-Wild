// Daily keep-alive (REQ-022; FR-13.6, SC-014). Pure application rule: one read, no write, so the
// free database project is not paused for inactivity. Depends only on the port below.

export interface KeepAliveStore {
  /** One read-only query. Throws when the database cannot be reached. */
  ping(): Promise<void>;
}

/** True when the database answered. The caller reports a failure; nothing is retried. */
export async function runKeepAlive(store: KeepAliveStore): Promise<boolean> {
  try {
    await store.ping();
    return true;
  } catch {
    return false;
  }
}
