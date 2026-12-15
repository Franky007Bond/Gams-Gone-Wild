import type { NextConfig } from "next";
import { securityHeaderRules } from "./src/server/security/headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // SC-012: no page sends a secret-bearing address to another site (REQ-024).
  headers: async () => securityHeaderRules(),
};

export default nextConfig;
