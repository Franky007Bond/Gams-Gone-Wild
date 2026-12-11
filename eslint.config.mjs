import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Dependency rules DR-1, DR-2, DR-5 (ARCHITECTURE.md), enforced at lint time.
const vendorPackages = ["@supabase/*", "resend", "@sentry/*", "recharts"];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // DR-1: presentation must not reach persistence or vendor SDKs directly.
    files: ["src/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/*", "@/server"],
              message: "DR-1: UI must call application commands, not server adapters.",
            },
            {
              group: vendorPackages.filter((p) => p !== "recharts"),
              message: "DR-1/DR-5: vendor SDKs are only used inside server adapters.",
            },
          ],
        },
      ],
    },
  },
  {
    // DR-2: domain code is independent of React, Next.js, and vendor SDK types.
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["react", "react-dom", "react/*", "next", "next/*"],
              message: "DR-2: domain must not depend on React or Next.js.",
            },
            { group: vendorPackages, message: "DR-2: domain must not depend on vendor SDK types." },
            {
              group: ["@/ui/*", "@/server/*"],
              message: "DR-7: data flows one way; domain must not import its callers.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);
