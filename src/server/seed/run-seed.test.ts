import { describe, expect, it } from "vitest";
import { parseSeedFile } from "../../domain/seed";
import type { SeedRow, SeedTable } from "../../domain/seed";
import { runSeed } from "./run-seed";
import type { SeedStore } from "./run-seed";

/** In-memory stand-in with ON CONFLICT DO NOTHING semantics. */
function memoryStore() {
  const tables = new Map<string, Map<string, SeedRow>>();
  const store: SeedStore = {
    async insertMissing(table: SeedTable, conflictColumn: string, rows: SeedRow[]) {
      const existing = tables.get(table) ?? new Map<string, SeedRow>();
      tables.set(table, existing);
      let inserted = 0;
      for (const row of rows) {
        const key = String(row[conflictColumn]);
        if (!existing.has(key)) {
          existing.set(key, row);
          inserted += 1;
        }
      }
      return inserted;
    },
  };
  return { store, tables };
}

const files = [
  parseSeedFile({
    version: 1,
    table: "resources",
    rows: [
      { seed_key: "r1", category: "gear", title: "Boots", url: "https://example.org/boots" },
      { seed_key: "r2", category: "endurance", title: "Base", url: "https://example.org/base" },
    ],
  }),
];

describe("add-only seeding (REQ-006 AC-02)", () => {
  const fixedNow = () => new Date("2026-12-12T08:00:00.000Z");

  it("AC-02 first run adds every row as approved, unattributed content", async () => {
    const { store, tables } = memoryStore();
    const report = await runSeed(files, store, fixedNow);
    expect(report.resources).toEqual({ inserted: 2, skipped: 0 });
    const row = tables.get("resources")?.get("r1");
    expect(row).toMatchObject({ status: "approved", approved_at: "2026-12-12T08:00:00.000Z" });
    expect(row).not.toHaveProperty("suggested_by");
  });

  it("AC-02 running twice leaves an Organizer edit unchanged and adds only missing rows", async () => {
    const { store, tables } = memoryStore();
    await runSeed(files, store, fixedNow);

    tables.get("resources")?.set("r1", { seed_key: "r1", title: "Edited by Organizer" });

    const extended = [
      ...files,
      parseSeedFile({
        version: 1,
        table: "resources",
        rows: [{ seed_key: "r3", category: "gear", title: "New", url: "https://example.org/new" }],
      }),
    ];
    const report = await runSeed(extended, store, fixedNow);

    expect(report.resources).toEqual({ inserted: 1, skipped: 2 });
    expect(tables.get("resources")?.get("r1")?.title).toBe("Edited by Organizer");
    expect(tables.get("resources")?.size).toBe(3);
  });

  it("AC-02 works with the default clock and an empty file list", async () => {
    const { store } = memoryStore();
    expect(await runSeed([], store)).toEqual({});
    const report = await runSeed(files, store);
    expect(report.resources?.inserted).toBe(2);
  });
});
