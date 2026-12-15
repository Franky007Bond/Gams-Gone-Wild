// Seed-file contract (AQ-5, SC-016). Versioned plain files in content/seed/ are validated here,
// then inserted add-only: rows that already exist are never overwritten.
// This module is also run directly by Node (scripts/seed.ts), so it has no imports.

export const SEED_VERSION = 1;

/** Per seedable table: the unique column that identifies a seed row, and the columns a seed may set. */
export const SEED_TABLES = {
  badge_catalogue: {
    conflictColumn: "key",
    columns: [
      "key",
      "family",
      "name",
      "description",
      "criterion",
      "threshold",
      "sort_order",
      "active",
    ],
  },
  astro_lines: {
    conflictColumn: "seed_key",
    columns: ["seed_key", "situation", "body", "pose", "active"],
  },
  resources: {
    conflictColumn: "seed_key",
    columns: ["seed_key", "category", "title", "description", "url"],
  },
  motivation_items: {
    conflictColumn: "seed_key",
    columns: ["seed_key", "kind", "body", "attribution", "video_url", "mood_tags"],
  },
} as const;

export type SeedTable = keyof typeof SEED_TABLES;
export type SeedRow = Record<string, unknown>;

export interface SeedFile {
  version: typeof SEED_VERSION;
  table: SeedTable;
  rows: SeedRow[];
}

export class SeedFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedFileError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSeedTable(value: unknown): value is SeedTable {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SEED_TABLES, value);
}

/**
 * Validates untrusted seed-file content. Rejects unknown tables and unknown columns, so a seed
 * can never set ids, status, approval, attribution, or any other server-owned column.
 */
export function parseSeedFile(input: unknown, label = "seed file"): SeedFile {
  if (!isPlainObject(input)) throw new SeedFileError(`${label}: expected an object`);
  if (input.version !== SEED_VERSION) {
    throw new SeedFileError(`${label}: unsupported version (expected ${SEED_VERSION})`);
  }
  if (!isSeedTable(input.table)) throw new SeedFileError(`${label}: unknown table`);
  if (!Array.isArray(input.rows)) throw new SeedFileError(`${label}: rows must be an array`);

  const table = input.table;
  const { conflictColumn, columns } = SEED_TABLES[table];
  const allowed: readonly string[] = columns;
  const seen = new Set<string>();

  const rows = input.rows.map((row: unknown, index: number): SeedRow => {
    if (!isPlainObject(row)) throw new SeedFileError(`${label}: row ${index} must be an object`);
    for (const column of Object.keys(row)) {
      if (!allowed.includes(column)) {
        throw new SeedFileError(`${label}: row ${index} has unsupported column "${column}"`);
      }
    }
    const key = row[conflictColumn];
    if (typeof key !== "string" || key.trim() === "") {
      throw new SeedFileError(`${label}: row ${index} needs a non-empty "${conflictColumn}"`);
    }
    if (seen.has(key)) throw new SeedFileError(`${label}: duplicate "${conflictColumn}" ${key}`);
    seen.add(key);
    return { ...row };
  });

  return { version: SEED_VERSION, table, rows };
}

/** Columns the server adds to seeded rows so they go live without a member attribution. */
export function seedDefaults(table: SeedTable, nowIso: string): SeedRow {
  if (table === "resources" || table === "motivation_items") {
    return { status: "approved", approved_at: nowIso };
  }
  return {};
}
