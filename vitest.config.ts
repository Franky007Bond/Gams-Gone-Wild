import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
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
      thresholds: { lines: 80 },
    },
  },
});
