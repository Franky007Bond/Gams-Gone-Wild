// Add-only content seeding. Run at setup or deploy: `pnpm seed` (server-side only, SC-016).
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment or .env.local.
import { fileURLToPath } from "node:url";
import { createAdminClient } from "../src/server/adapters/supabase-admin.ts";
import { loadSeedFiles } from "../src/server/seed/load-seed-files.ts";
import { runSeed } from "../src/server/seed/run-seed.ts";
import { createSupabaseSeedStore } from "../src/server/seed/supabase-seed-store.ts";

const files = await loadSeedFiles(fileURLToPath(new URL("../content/seed", import.meta.url)));
const report = await runSeed(files, createSupabaseSeedStore(createAdminClient()));

if (files.length === 0) console.log("No seed files found in content/seed.");
for (const [table, { inserted, skipped }] of Object.entries(report)) {
  console.log(`${table}: ${inserted} added, ${skipped} already present`);
}
