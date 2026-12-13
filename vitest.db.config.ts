import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Row-level-security and migration tests against a local Supabase stack (`supabase start`).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/db/**/*.db.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Tests share one database; run files one after another.
    fileParallelism: false,
  },
});
