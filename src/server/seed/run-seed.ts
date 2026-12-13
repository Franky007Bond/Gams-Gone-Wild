// Add-only seeding (SC-016). Server-side only; run at setup or deploy via scripts/seed.ts.
// Relative imports with extensions because Node runs this chain directly.
import { SEED_TABLES, seedDefaults } from "../../domain/seed.ts";
import type { SeedFile, SeedRow, SeedTable } from "../../domain/seed.ts";

/** Inserts rows that are missing; must leave existing rows untouched. Returns the count inserted. */
export interface SeedStore {
  insertMissing(table: SeedTable, conflictColumn: string, rows: SeedRow[]): Promise<number>;
}

export type SeedReport = Record<string, { inserted: number; skipped: number }>;

export async function runSeed(
  files: SeedFile[],
  store: SeedStore,
  now: () => Date = () => new Date(),
): Promise<SeedReport> {
  const report: SeedReport = {};
  const nowIso = now().toISOString();

  for (const file of files) {
    const { conflictColumn } = SEED_TABLES[file.table];
    const defaults = seedDefaults(file.table, nowIso);
    const rows = file.rows.map((row) => ({ ...row, ...defaults }));
    const inserted = await store.insertMissing(file.table, conflictColumn, rows);

    const entry = report[file.table] ?? { inserted: 0, skipped: 0 };
    entry.inserted += inserted;
    entry.skipped += rows.length - inserted;
    report[file.table] = entry;
  }
  return report;
}
