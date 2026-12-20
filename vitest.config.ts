import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Plain Node by default: jsdom is heavy. Component tests opt in with a
    // `// @vitest-environment jsdom` comment on the first line.
    environment: "node",
    // The boundary tests under tests/ read every source file synchronously; with coverage on and
    // many workers at once on Windows that can pass 5 s without anything being wrong.
    testTimeout: 15_000,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    // Database tests need a running Supabase stack; they run via `pnpm test:db`.
    exclude: [...configDefaults.exclude, "tests/db/**"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.d.ts",
        // No runtime statements: an empty barrel and interface-only contracts. Remove each
        // exclusion as soon as real code lands in the file.
        "src/domain/index.ts",
        "src/server/adapters/index.ts",
      ],
      // AGENTS.md: at least 80% of lines overall. 100% paths (training load,
      // badge rules, import reader, authorization, ...) get per-path thresholds
      // in the issues that create them.
      thresholds: {
        lines: 80,
        // AGENTS.md: 100% for training load and trend hints (REQ-010).
        "src/domain/training.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        // AGENTS.md: 100% for goal progress (REQ-011).
        "src/domain/goals.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        // AGENTS.md: 100% for badge rules (REQ-012); the challenge rules share the threshold.
        "src/domain/badges.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/domain/challenges.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        // AGENTS.md: 100% for authorization checks (REQ-005 role, removal, and invite rules).
        "src/domain/members.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        // AGENTS.md: 100% for the import reader and activity-type mapping (REQ-008).
        "src/import/reader.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/import/activity-label.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/account/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/members/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for authorization checks (REQ-015 Organizer content writes, SC-016).
        "src/server/resources/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for authorization checks (REQ-016 Organizer queue, group health with its
        // small-count suppression, and the trek date; SC-001, SC-016, SC-019).
        "src/server/organizer/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/trek/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/domain/health.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        // AGENTS.md: 100% for every ACTIVE SC Verification line (REQ-019: SC-006 allowlist and
        // extra-field refusal, SC-001 Organizer-only dashboard).
        "src/domain/usage.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/server/analytics/events.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/analytics/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for every ACTIVE SC Verification line (REQ-021: SC-014 own-aggregates-only
        // recap, unsubscribe token and link, no secret or provider text leaving the server).
        "src/domain/recap.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/server/recap/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/recap/token.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/server/recap/render.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/adapters/resend.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for every ACTIVE SC Verification line (REQ-020: SC-007 redaction of
        // crash, import, and recap reports; SC-015 EU-only provider address).
        "src/domain/error-report.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/adapters/sentry.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/monitoring/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for every ACTIVE SC Verification line (REQ-022: SC-014 constant-time
        // trigger check, read-only keep-alive, refusals without side effects).
        "src/server/jobs/auth.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/server/jobs/keep-alive.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/jobs/commands.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/server/adapters/supabase-keepalive.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for authorization checks (REQ-017: SC-016 Organizer-only Astro line
        // writes) and the selection rules (FR-12.3 Quiet Astro, FR-12.4 no repeat of the last five).
        "src/domain/astro-lines.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/server/astro/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for authorization checks (REQ-024: SC-002 id check, SC-012 referrer
        // policy for the pages whose address holds a secret).
        "src/domain/ids.ts": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/server/security/headers.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        // AGENTS.md: 100% for authorization checks (REQ-028: the Organizer-only challenge writes of
        // REQ-012 had no threshold; tests/verification-matrix.test.ts now requires one for every
        // server service that asks the store `isOrganizer(...)`).
        "src/server/challenges/service.ts": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
      },
    },
  },
});
